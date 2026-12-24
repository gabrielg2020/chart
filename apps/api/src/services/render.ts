import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ExportPixelLimits } from '@chart/contract';
import {
	FontFamily,
	type Page,
	pageFontFaces,
	pageIcons,
	type Rect,
	type RenderOptions,
	renderPageToSvg,
	type Theme,
} from '@chart/diagram';
import { Resvg } from '@resvg/resvg-js';

export interface AssetPaths {
	iconsDir: string;
	fontsDir: string;
}

export interface RenderChartOptions {
	theme: Theme;
	background: 'solid' | 'transparent';
	/** Pixels for each unit of the page. PNG only, and lowered for a very large picture. */
	scale: number;
	format: 'svg' | 'png';
	/** Draws only this part of the page. */
	crop?: Rect;
	/** Lowers the scale until neither side of a PNG is longer than this many pixels. */
	maxSide?: number;
	/** Lowers the scale of a PNG until it has no more pixels than this. */
	maxPixels?: number;
}

export interface RenderedChart {
	body: Uint8Array | string;
	contentType: string;
	width: number;
	height: number;
}

/** Drawing takes 8 bytes of memory for each pixel, so this is 320 MB. */

const FontFiles = [
	{ bold: false, italic: false, file: 'IBMPlexSans-Regular' },
	{ bold: false, italic: true, file: 'IBMPlexSans-Italic' },
	{ bold: true, italic: false, file: 'IBMPlexSans-SemiBold' },
	{ bold: true, italic: true, file: 'IBMPlexSans-SemiBoldItalic' },
] as const;

/** Shown for an icon that is in the catalogue but missing on disk, so the chart still exports. */
const missingIcon =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect x="2" y="2" width="44" height="44" rx="6" fill="none" stroke="#8291aa" stroke-width="2" stroke-dasharray="5 4"/></svg>';

function toDataUri(svg: string): string {
	return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** The repository root, whether this runs from `src/services` or from the bundle in `dist`. */
function findRoot(from: string): string {
	let folder = from;
	while (!existsSync(join(folder, 'packages', 'diagram', 'fonts'))) {
		const parent = dirname(folder);
		if (parent === folder) return from;
		folder = parent;
	}
	return folder;
}

function defaultAssetPaths(): AssetPaths {
	const packages = join(findRoot(import.meta.dirname), 'packages');
	return {
		iconsDir: join(packages, 'catalogue', 'icons'),
		fontsDir: join(packages, 'diagram', 'fonts'),
	};
}

export const DefaultAssetPaths: AssetPaths = defaultAssetPaths();

const icons = new Map<string, Promise<string>>();
const fontRules = new Map<string, Promise<string>>();

function remember(
	cache: Map<string, Promise<string>>,
	path: string,
	read: () => Promise<string>,
): Promise<string> {
	let entry = cache.get(path);
	if (!entry) {
		entry = read();
		cache.set(path, entry);
		entry.catch(() => cache.delete(path));
	}
	return entry;
}

function isMissingFile(error: unknown): boolean {
	return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

async function readIcon(path: string): Promise<string> {
	try {
		return await readFile(path, 'utf8');
	} catch (error) {
		if (isMissingFile(error)) return missingIcon;
		throw error;
	}
}

async function loadIcons(
	page: Page,
	theme: Theme,
	{ iconsDir }: AssetPaths,
): Promise<Map<string, string>> {
	const loaded = await Promise.all(
		pageIcons(page, theme).map(async (icon): Promise<[string, string]> => {
			const path = join(iconsDir, icon);
			return [icon, await remember(icons, path, () => readIcon(path))];
		}),
	);
	return new Map(loaded);
}

async function readFontRule(path: string, weight: number, style: string): Promise<string> {
	const data = (await readFile(path)).toString('base64');
	return `@font-face{font-family:'${FontFamily}';font-weight:${weight};font-style:${style};src:url(data:font/woff2;base64,${data}) format('woff2')}`;
}

async function loadFontCss(page: Page, { fontsDir }: AssetPaths): Promise<string> {
	const faces = pageFontFaces(page);
	const needed = FontFiles.filter(({ bold, italic }) =>
		faces.some((face) => face.bold === bold && face.italic === italic),
	);
	const rules = needed.map(({ bold, italic, file }) => {
		const path = join(fontsDir, `${file}.woff2`);
		return remember(fontRules, path, () =>
			readFontRule(path, bold ? 600 : 400, italic ? 'italic' : 'normal'),
		);
	});
	return (await Promise.all(rules)).join('');
}

function fittingScale(
	{ width, height }: { width: number; height: number },
	{
		scale,
		maxSide = Number.POSITIVE_INFINITY,
		maxPixels = ExportPixelLimits.owner,
	}: RenderChartOptions,
): number {
	const fitting = Math.min(
		scale,
		maxSide / Math.max(width, height),
		Math.sqrt(maxPixels / (width * height)),
	);
	const onePixelThick = 1.01 / Math.min(width, height);
	return Math.max(fitting, onePixelThick);
}

const rootTag = /^\s*<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/;
const unwantedOnSymbol = /\s(?:xmlns|width|height|overflow|baseProfile|xml:space)="[^"]*"/g;

function toSymbol(svg: string, id: string): string {
	const [, attributes = '', content = ''] = rootTag.exec(svg) ?? [];
	const kept = attributes.replace(unwantedOnSymbol, '');
	return `<symbol id="${id}" overflow="visible"${kept}>${content}</symbol>`;
}

/**
 * Draws a page with its icons as shapes of the picture itself. The PNG library gives every picture
 * inside a picture a canvas as large as the whole, so 150 icons would take 26 seconds, not 0.1.
 */
function drawForPng(
	page: Page,
	options: Omit<RenderOptions, 'iconHref'>,
	icons: ReadonlyMap<string, string>,
): ReturnType<typeof renderPageToSvg> {
	const names = [...icons.keys()];
	const drawing = renderPageToSvg(page, {
		...options,
		iconHref: (icon) => `#icon-${names.indexOf(icon)}`,
	});
	const symbols = names.map((icon, index) =>
		toSymbol(icons.get(icon) ?? missingIcon, `icon-${index}`),
	);
	// Everything typed by a person is escaped by now, so these can only be our own tags.
	const svg = drawing.svg
		.replaceAll('<image href="#icon-', '<use href="#icon-')
		.replace('>', () => `><defs>${symbols.join('')}</defs>`);
	return { ...drawing, svg };
}

function toPng(
	{ svg, width, height }: ReturnType<typeof renderPageToSvg>,
	scale: number,
	{ fontsDir }: AssetPaths,
): RenderedChart {
	const image = new Resvg(svg, {
		fitTo:
			width >= height
				? { mode: 'width', value: Math.max(1, Math.floor(width * scale)) }
				: { mode: 'height', value: Math.max(1, Math.floor(height * scale)) },
		font: {
			loadSystemFonts: false,
			fontFiles: FontFiles.map(({ file }) => join(fontsDir, `${file}.ttf`)),
			defaultFontFamily: FontFamily,
		},
		logLevel: 'off',
	}).render();
	return {
		body: image.asPng(),
		contentType: 'image/png',
		width: image.width,
		height: image.height,
	};
}

/**
 * Draws one page as a file that needs nothing else: icons and fonts are inside it. A PNG holds up
 * the thread it is drawn on, so the server only calls this from a worker.
 */
export async function renderChart(
	page: Page,
	options: RenderChartOptions,
	assets: AssetPaths = DefaultAssetPaths,
): Promise<RenderedChart> {
	const { theme, background, crop, format } = options;
	const shared = { theme, background, ...(crop ? { crop } : {}) };
	const icons = await loadIcons(page, theme, assets);
	if (format === 'png') {
		const drawing = drawForPng(page, shared, icons);
		return toPng(drawing, fittingScale(drawing, options), assets);
	}
	const hrefs = new Map([...icons].map(([icon, source]) => [icon, toDataUri(source)]));
	const { svg, width, height } = renderPageToSvg(page, {
		...shared,
		fontCss: await loadFontCss(page, assets),
		iconHref: (icon) => hrefs.get(icon) ?? toDataUri(missingIcon),
	});
	return { body: svg, contentType: 'image/svg+xml; charset=utf-8', width, height };
}
