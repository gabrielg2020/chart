import type { Colour, PaletteName } from '../model/schema.ts';

export type ColourRole = 'fill' | 'stroke' | 'text';

const cssColours: ReadonlyMap<string, string> = new Map(
	Object.entries({
		aqua: '#00ffff',
		aquamarine: '#7fffd4',
		azure: '#f0ffff',
		beige: '#f5f5dc',
		black: '#000000',
		blue: '#0000ff',
		blueviolet: '#8a2be2',
		brown: '#a52a2a',
		chocolate: '#d2691e',
		coral: '#ff7f50',
		cornflowerblue: '#6495ed',
		crimson: '#dc143c',
		cyan: '#00ffff',
		darkblue: '#00008b',
		darkcyan: '#008b8b',
		darkgray: '#a9a9a9',
		darkgreen: '#006400',
		darkgrey: '#a9a9a9',
		darkorange: '#ff8c00',
		darkred: '#8b0000',
		darkslategray: '#2f4f4f',
		darkslategrey: '#2f4f4f',
		deeppink: '#ff1493',
		deepskyblue: '#00bfff',
		dimgray: '#696969',
		dimgrey: '#696969',
		dodgerblue: '#1e90ff',
		firebrick: '#b22222',
		forestgreen: '#228b22',
		fuchsia: '#ff00ff',
		gold: '#ffd700',
		goldenrod: '#daa520',
		gray: '#808080',
		green: '#008000',
		grey: '#808080',
		honeydew: '#f0fff0',
		hotpink: '#ff69b4',
		indianred: '#cd5c5c',
		indigo: '#4b0082',
		ivory: '#fffff0',
		khaki: '#f0e68c',
		lavender: '#e6e6fa',
		lemonchiffon: '#fffacd',
		lightblue: '#add8e6',
		lightcoral: '#f08080',
		lightcyan: '#e0ffff',
		lightgray: '#d3d3d3',
		lightgreen: '#90ee90',
		lightgrey: '#d3d3d3',
		lightpink: '#ffb6c1',
		lightsalmon: '#ffa07a',
		lightskyblue: '#87cefa',
		lightsteelblue: '#b0c4de',
		lightyellow: '#ffffe0',
		lime: '#00ff00',
		limegreen: '#32cd32',
		magenta: '#ff00ff',
		maroon: '#800000',
		mediumpurple: '#9370db',
		mediumseagreen: '#3cb371',
		midnightblue: '#191970',
		mintcream: '#f5fffa',
		mistyrose: '#ffe4e1',
		moccasin: '#ffe4b5',
		navy: '#000080',
		olive: '#808000',
		orange: '#ffa500',
		orangered: '#ff4500',
		orchid: '#da70d6',
		palegreen: '#98fb98',
		paleturquoise: '#afeeee',
		peachpuff: '#ffdab9',
		pink: '#ffc0cb',
		plum: '#dda0dd',
		powderblue: '#b0e0e6',
		purple: '#800080',
		rebeccapurple: '#663399',
		red: '#ff0000',
		royalblue: '#4169e1',
		salmon: '#fa8072',
		seagreen: '#2e8b57',
		sienna: '#a0522d',
		silver: '#c0c0c0',
		skyblue: '#87ceeb',
		slateblue: '#6a5acd',
		slategray: '#708090',
		slategrey: '#708090',
		steelblue: '#4682b4',
		tan: '#d2b48c',
		teal: '#008080',
		thistle: '#d8bfd8',
		tomato: '#ff6347',
		turquoise: '#40e0d0',
		violet: '#ee82ee',
		wheat: '#f5deb3',
		white: '#ffffff',
		whitesmoke: '#f5f5f5',
		yellow: '#ffff00',
		yellowgreen: '#9acd32',
	}),
);

function toHexPair(value: number): string {
	return Math.round(Math.min(255, Math.max(0, value)))
		.toString(16)
		.padStart(2, '0');
}

/** A six digit hex colour in lower case, `none`, or null when it cannot be read. */
export function parseCssColour(value: string): string | null {
	const text = value.trim().toLowerCase();
	if (text === 'none' || text === 'transparent') return 'none';
	const named = cssColours.get(text);
	if (named) return named;
	const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])[0-9a-f]?$/.exec(text);
	if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
	const long = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(text);
	if (long) return `#${long[1]}`;
	const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+)%?\s*)?\)$/.exec(
		text,
	);
	if (!rgb) return null;
	if (rgb[4] !== undefined && Number(rgb[4]) === 0) return 'none';
	return `#${toHexPair(Number(rgb[1]))}${toHexPair(Number(rgb[2]))}${toHexPair(Number(rgb[3]))}`;
}

function channels(hex: string): [red: number, green: number, blue: number] {
	const value = Number.parseInt(hex.slice(1), 16);
	return [value >> 16, (value >> 8) & 255, value & 255];
}

/** Hue from 0 to 360 and saturation from 0 to 1. */
function hueAndSaturation(hex: string): { hue: number; saturation: number } {
	const [red, green, blue] = channels(hex);
	const highest = Math.max(red, green, blue);
	const spread = highest - Math.min(red, green, blue);
	if (spread === 0) return { hue: 0, saturation: 0 };
	const turn =
		highest === red
			? ((green - blue) / spread + 6) % 6
			: highest === green
				? (blue - red) / spread + 2
				: (red - green) / spread + 4;
	return { hue: turn * 60, saturation: spread / highest };
}

export function isNeutral(hex: string): boolean {
	return hueAndSaturation(hex).saturation < 0.12;
}

const paletteHues: [upTo: number, name: PaletteName][] = [
	[12, 'red'],
	[38, 'orange'],
	[66, 'yellow'],
	[150, 'green'],
	[192, 'teal'],
	[245, 'blue'],
	[288, 'purple'],
	[340, 'pink'],
	[360, 'red'],
];

/** The palette colour of the same hue, for a colour that has to suit a light and a dark canvas. */
export function nearestPalette(hex: string): PaletteName {
	const { hue } = hueAndSaturation(hex);
	if (isNeutral(hex)) return 'grey';
	return paletteHues.find(([upTo]) => hue <= upTo)?.[1] ?? 'grey';
}

/** The swatches in draw.io's own style panel, which it also adapts to a dark canvas. */
const drawioPalette: ReadonlyMap<string, PaletteName> = new Map([
	['#f5f5f5', 'grey'],
	['#666666', 'grey'],
	['#dae8fc', 'blue'],
	['#6c8ebf', 'blue'],
	['#7ea6e0', 'blue'],
	['#d5e8d4', 'green'],
	['#82b366', 'green'],
	['#97d077', 'green'],
	['#ffe6cc', 'orange'],
	['#d79b00', 'orange'],
	['#ffa500', 'orange'],
	['#ffcd28', 'yellow'],
	['#fff2cc', 'yellow'],
	['#d6b656', 'yellow'],
	['#ffd966', 'yellow'],
	['#f8cecc', 'red'],
	['#b85450', 'red'],
	['#ea6b66', 'red'],
	['#e1d5e7', 'purple'],
	['#9673a6', 'purple'],
	['#b5739d', 'pink'],
	['#d5739d', 'pink'],
	['#e6d0de', 'pink'],
	['#996185', 'pink'],
]);

const defaults: Record<ColourRole, ReadonlySet<string>> = {
	fill: new Set(['#ffffff']),
	stroke: new Set(['#000000']),
	text: new Set(['#000000', '#333333']),
};

export interface DrawioColourOptions {
	/** Colours that only mean the shape has not been recoloured. */
	stock?: ReadonlySet<string>;
}

/** Undefined means the default, which adapts to the theme. */
export function readDrawioColour(
	value: string | undefined | null,
	role: ColourRole,
	{ stock }: DrawioColourOptions = {},
): Colour | undefined {
	if (!value) return undefined;
	const pair = splitLightDark(value);
	const light = parseCssColour(pair ? pair[0] : value);
	if (light === null) return undefined;
	if (light === 'none') return role === 'text' ? undefined : 'none';
	if (stock?.has(light)) return undefined;
	const dark = pair ? parseCssColour(pair[1]) : null;
	if (dark && dark !== 'none') {
		if (stock?.has(dark)) return undefined;
		if (isNeutral(light) && isNeutral(dark)) {
			return defaults[role].has(light) ? undefined : 'grey';
		}
		return nearestPalette(isNeutral(light) ? dark : light);
	}
	if (defaults[role].has(light)) return undefined;
	return drawioPalette.get(light) ?? (light as Colour);
}

/** The two halves of `light-dark(a, b)`, minding that either may be `rgb(1, 2, 3)`. */
function splitLightDark(value: string): [light: string, dark: string] | null {
	const match = /^\s*light-dark\((.*)\)\s*$/i.exec(value);
	if (!match) return null;
	const inside = match[1] as string;
	let depth = 0;
	for (let index = 0; index < inside.length; index += 1) {
		const character = inside[index];
		if (character === '(') depth += 1;
		else if (character === ')') depth -= 1;
		else if (character === ',' && depth === 0) {
			return [inside.slice(0, index).trim(), inside.slice(index + 1).trim()];
		}
	}
	return null;
}
