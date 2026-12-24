import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Shapes } from '@chart/catalogue';
import {
	type ChartNode,
	createEdge,
	createNode,
	createPage,
	measureText,
	nodeEndpoint,
	type Page,
	type TextFont,
} from '@chart/diagram';
import { Resvg } from '@resvg/resvg-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DefaultAssetPaths, type RenderChartOptions, renderChart } from './render.ts';

const png: RenderChartOptions = { theme: 'light', background: 'solid', scale: 1, format: 'png' };
const svg: RenderChartOptions = { ...png, format: 'svg' };

function pageOf(...nodes: ChartNode[]): Page {
	return createPage({ nodes: Object.fromEntries(nodes.map((node) => [node.id, node])) });
}

function pngSize(body: Uint8Array | string): { width: number; height: number } {
	const bytes = Buffer.from(body as Uint8Array);
	expect(bytes.subarray(1, 4).toString()).toBe('PNG');
	return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

const samplePage = ((): Page => {
	const api = createNode({ shape: 'aws.lambda', text: 'API' });
	const store = createNode({ shape: 'general.database', x: 300, text: 'Charts' });
	const edge = createEdge({
		source: nodeEndpoint(api.id),
		target: nodeEndpoint(store.id),
		text: 'reads',
		style: { italic: true },
	});
	return { ...pageOf(api, store), edges: { [edge.id]: edge } };
})();

describe('renderChart as SVG', () => {
	it('carries its icons and only the fonts it uses', async () => {
		const { body, contentType } = await renderChart(samplePage, svg);
		const text = String(body);
		expect(contentType).toContain('image/svg+xml');
		expect(text).toContain('href="data:image/svg+xml;base64,');
		expect(text.match(/@font-face/g)).toHaveLength(2);
		expect(text).toContain('font-style:italic');
		expect(text).not.toContain('font-weight:600');
		expect(text.replaceAll('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:/);
	});
});

/** Any picture as pixels, drawn the plain way: with its icons as pictures inside the picture. */
function readPixels(picture: string, width: number): Buffer {
	const fontFiles = ['Regular', 'Italic', 'SemiBold', 'SemiBoldItalic'].map((name) =>
		join(DefaultAssetPaths.fontsDir, `IBMPlexSans-${name}.ttf`),
	);
	const font = { loadSystemFonts: false, fontFiles };
	return new Resvg(picture, { fitTo: { mode: 'width', value: width }, font }).render().pixels;
}

async function countDifferences(page: Page, assets = DefaultAssetPaths): Promise<number> {
	const drawn = await renderChart(page, png, assets);
	const { width, height } = drawn;
	const data = Buffer.from(drawn.body as Uint8Array).toString('base64');
	const pixels = readPixels(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><image href="data:image/png;base64,${data}" width="${width}" height="${height}"/></svg>`,
		width,
	);
	const expected = readPixels(String((await renderChart(page, svg, assets)).body), width);
	expect(pixels).toHaveLength(expected.length);
	return expected.filter((value, index) => Math.abs(value - (pixels[index] as number)) > 40).length;
}

function pageOfIcons(count: number): Page {
	const cloud = Shapes.filter((shape) => /^(aws|gcp)\./.test(shape.id));
	const nodes = Array.from({ length: count }, (_, index) => {
		const { id } = cloud[Math.floor((index * cloud.length) / count)] as (typeof cloud)[number];
		const at = { x: (index % 25) * 160, y: Math.floor(index / 25) * 160 };
		return createNode({ shape: id, ...at, width: 64, height: 64 });
	});
	return pageOf(...nodes);
}

describe('renderChart as PNG', () => {
	it('looks the same as the SVG, icons included', async () => {
		expect(await countDifferences(pageOfIcons(24))).toBe(0);
		expect(await countDifferences(samplePage)).toBe(0);
	});

	it('draws a large picture full of icons in a moment', async () => {
		// This took 26 seconds when each icon was a picture inside the picture.
		const { width } = await renderChart(pageOfIcons(150), { ...png, scale: 4 });
		expect(width).toBeGreaterThan(10_000);
	}, 10_000);

	it('scales, and reports the size it drew', async () => {
		const once = await renderChart(samplePage, png);
		const twice = await renderChart(samplePage, { ...png, scale: 2 });
		expect(pngSize(once.body)).toEqual({ width: once.width, height: once.height });
		expect(twice.width).toBe(once.width * 2);
	});

	it('lowers the scale to fit maxSide, and never raises it', async () => {
		const { width, height } = await renderChart(samplePage, { ...png, scale: 4, maxSide: 300 });
		expect(Math.max(width, height)).toBe(300);
		const small = await renderChart(samplePage, { ...png, maxSide: 5000 });
		expect(small.width).toBeLessThan(600);
	});

	it('draws only the crop, at its own size', async () => {
		const crop = { x: 290, y: -10, width: 120, height: 130 };
		const { width, height } = await renderChart(samplePage, { ...png, crop, scale: 2 });
		expect([width, height]).toEqual([240, 260]);
	});

	it('keeps an enormous page under 40 megapixels', async () => {
		const page = pageOf(
			createNode({ shape: 'general.rectangle', x: -900_000, y: -400_000 }),
			createNode({ shape: 'general.rectangle', x: 900_000, y: 400_000 }),
		);
		const { width, height } = await renderChart(page, { ...png, scale: 4 });
		expect(width * height).toBeLessThanOrEqual(40_000_000);
		expect(width * height).toBeGreaterThan(35_000_000);
		const small = await renderChart(page, { ...png, scale: 4, maxPixels: 1_000_000 });
		expect(small.width * small.height).toBeLessThanOrEqual(1_000_000);
	}, 20_000);

	it('draws an empty page, and one far wider than it is tall', async () => {
		expect(pngSize((await renderChart(createPage(), png)).body).width).toBeGreaterThan(0);
		const thin = pageOf(createNode({ shape: 'general.rectangle', width: 100_000, height: 1 }));
		const { width, height } = await renderChart(thin, { ...png, maxSide: 64 });
		expect(width).toBeGreaterThan(0);
		expect(height).toBeGreaterThan(0);
	});

	it('reads every shape in the catalogue back as valid SVG', async () => {
		const nodes = Shapes.map((shape, index) =>
			createNode({
				shape: shape.id,
				x: (index % 40) * 260,
				y: Math.floor(index / 40) * 200,
				width: 60,
				height: 60,
				text: `${shape.name} <&> \u0000`,
			}),
		);
		const { width } = await renderChart(pageOf(...nodes), { ...png, scale: 0.1 });
		expect(width).toBeGreaterThan(900);
	}, 20_000);
});

describe('missing files', () => {
	let empty = '';
	beforeAll(async () => {
		empty = await mkdtemp(join(tmpdir(), 'chart-icons-'));
	});
	afterAll(async () => {
		await rm(empty, { recursive: true, force: true });
	});

	it('draws a placeholder for an icon that is not on disk', async () => {
		const assets = { ...DefaultAssetPaths, iconsDir: empty };
		const { body } = await renderChart(samplePage, svg, assets);
		expect(String(body)).toContain('href="data:image/svg+xml;base64,');
		expect(await countDifferences(samplePage, assets)).toBe(0);
	});
});

describe('measured text', () => {
	const samples = [
		'Application Load Balancer',
		'pine-cabin-waitlist-link-signing',
		'AV To Te Ty We y. Amazon ElastiCache for Redis',
		'created_at: timestamp with time zone',
		'fi ffi office workflow 0123456789',
		'VPC 10.0.0.0/16 (eu-west-2) -> https://example.com/api?x=1',
		'Café naïve Ærøskøbing Łódź',
	];
	const drawnWidth = (text: string, { fontSize, bold, italic }: TextFont): number => {
		const measure = (content: string): number => {
			const source = `<svg xmlns="http://www.w3.org/2000/svg" width="9000" height="400"><text x="50" y="200" font-family="IBM Plex Sans" font-size="${fontSize}" font-weight="${bold ? 600 : 400}" font-style="${italic ? 'italic' : 'normal'}">|${content.replaceAll('&', '&amp;').replaceAll('>', '&gt;')}|</text></svg>`;
			const fontFiles = ['Regular', 'Italic', 'SemiBold', 'SemiBoldItalic'].map((name) =>
				join(DefaultAssetPaths.fontsDir, `IBMPlexSans-${name}.ttf`),
			);
			const box = new Resvg(source, { font: { loadSystemFonts: false, fontFiles } }).getBBox();
			return box?.width ?? 0;
		};
		return measure(text) - measure('');
	};

	it.each([
		{ fontSize: 100, bold: false, italic: false },
		{ fontSize: 100, bold: false, italic: true },
		{ fontSize: 100, bold: true, italic: false },
		{ fontSize: 100, bold: true, italic: true },
	])('matches the letters as drawn, within 1% ($bold, $italic)', (font) => {
		for (const sample of samples) {
			const ratio = measureText(sample, font) / drawnWidth(sample, font);
			expect(Math.abs(ratio - 1), sample).toBeLessThan(0.01);
		}
	});
});
