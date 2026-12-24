import type { Colour, PaletteName } from '../model/schema.ts';
import type { Theme } from './types.ts';

interface ThemeColours {
	canvas: string;
	dot: string;
	ink: string;
	inkSoft: string;
	/** Lines between shapes, unless the owner picked a colour. */
	line: string;
}

/** Canvas and ink match `apps/web/src/styles/tokens.css`. */
export const Themes: Record<Theme, ThemeColours> = {
	light: {
		canvas: '#ffffff',
		dot: '#ccd5e1',
		ink: '#16202e',
		inkSoft: '#526077',
		line: '#55647c',
	},
	dark: {
		canvas: '#0f1929',
		dot: '#2b3b56',
		ink: '#e7edf6',
		inkSoft: '#9babc4',
		line: '#93a4bf',
	},
};

export interface Swatch {
	fill: string;
	stroke: string;
	text: string;
}

/** One lightness for every hue in each role, so the colours read as a family and none shouts. */
export const PaletteSwatches: Record<PaletteName, Record<Theme, Swatch>> = {
	default: {
		light: { fill: '#ffffff', stroke: '#3b4a61', text: '#16202e' },
		dark: { fill: '#0f1929', stroke: '#b3c1d6', text: '#e7edf6' },
	},
	grey: {
		light: { fill: '#eff2f7', stroke: '#758193', text: '#3c485b' },
		dark: { fill: '#252e3c', stroke: '#9dacc1', text: '#d7dfea' },
	},
	red: {
		light: { fill: '#ffeae8', stroke: '#cc504c', text: '#7c2a28' },
		dark: { fill: '#422422', stroke: '#eb8d86', text: '#fed2cd' },
	},
	orange: {
		light: { fill: '#ffecdf', stroke: '#d07936', text: '#6e3602' },
		dark: { fill: '#402716', stroke: '#e39761', text: '#f9d6bf' },
	},
	yellow: {
		light: { fill: '#fff3d0', stroke: '#bf9a1f', text: '#5f4a04' },
		dark: { fill: '#3b3219', stroke: '#daba61', text: '#ebddb9' },
	},
	green: {
		light: { fill: '#e2f7e7', stroke: '#309656', text: '#0a562b' },
		dark: { fill: '#1b3422', stroke: '#6fc087', text: '#c6e8ce' },
	},
	teal: {
		light: { fill: '#dcf6f5', stroke: '#009390', text: '#025351' },
		dark: { fill: '#093534', stroke: '#35c1bd', text: '#b9e9e6' },
	},
	blue: {
		light: { fill: '#e7f0ff', stroke: '#437bd6', text: '#1f4583' },
		dark: { fill: '#202e45', stroke: '#80abf3', text: '#ccdfff' },
	},
	purple: {
		light: { fill: '#f1ecff', stroke: '#8766cd', text: '#4e367c' },
		dark: { fill: '#302942', stroke: '#b29beb', text: '#e1d8fc' },
	},
	pink: {
		light: { fill: '#ffe9f2', stroke: '#c0528c', text: '#742a51' },
		dark: { fill: '#3f2431', stroke: '#e18cb5', text: '#f9d1e3' },
	},
};

/** Paper of a sticky note, which stays yellow in both themes. */
export const StickyNoteSwatch: Record<Theme, Swatch> = {
	light: { fill: '#fff1b3', stroke: '#e3c96a', text: '#4d3d0a' },
	dark: { fill: '#e0cd88', stroke: '#b9a45a', text: '#33290a' },
};

type Channels = [red: number, green: number, blue: number];

export function isHex(colour: string): boolean {
	return /^#[0-9a-f]{6}$/i.test(colour);
}

export function isNamed(colour: Colour | undefined): colour is PaletteName {
	return colour !== undefined && colour !== 'none' && !colour.startsWith('#');
}

function channels(hex: string): Channels {
	return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)) as Channels;
}

export function mixColours(from: string, to: string, amount: number): string {
	const target = channels(to);
	return `#${channels(from)
		.map((value, index) => Math.round(value + ((target[index] as number) - value) * amount))
		.map((value) => value.toString(16).padStart(2, '0'))
		.join('')}`;
}

function luminance(hex: string): number {
	const [red, green, blue] = channels(hex)
		.map((value) => value / 255)
		.map((value) =>
			value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
		) as Channels;
	return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

/** Contrast ratio from 1 to 21, as WCAG defines it. */
export function contrastRatio(a: string, b: string): number {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
	return (light + 0.05) / (dark + 0.05);
}

const smallestContrast = 4.5;
/** White on the pinks and purples of AWS lands just under 4.5, and still beats black to the eye. */
const nearlyEnoughContrast = 4.3;

/** Dark or light letters, whichever read better on the background. */
export function readableText(background: string): string {
	const dark = Themes.light.ink;
	const light = '#ffffff';
	const best = contrastRatio(dark, background) >= contrastRatio(light, background) ? dark : light;
	// On a few middling fills neither reads well, but black always does.
	return contrastRatio(best, background) >= nearlyEnoughContrast ? best : '#000000';
}

/** The colour itself where it can be read on the background, and otherwise a stronger one. */
export function readableTint(colour: string, background: string): string {
	const ink = readableText(background);
	for (let amount = 0; amount < 1; amount += 0.1) {
		const candidate = mixColours(colour, ink, amount);
		if (contrastRatio(candidate, background) >= smallestContrast) return candidate;
	}
	return ink;
}

/** An outline for a fill the owner mixed, visible on either canvas. */
export function outlineFor(fill: string): string {
	return luminance(fill) < 0.06
		? mixColours(fill, '#ffffff', 0.4)
		: mixColours(fill, '#000000', 0.28);
}

/** `default` and a missing colour both give the fallback, which is what suits the shape. */
export function resolveColour(
	colour: Colour | undefined,
	role: keyof Swatch,
	theme: Theme,
	fallback: string,
): string {
	if (colour === undefined || colour === 'default') return fallback;
	return isNamed(colour) ? PaletteSwatches[colour][theme][role] : colour;
}
