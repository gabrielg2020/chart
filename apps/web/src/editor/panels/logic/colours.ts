import type { Colour, PaletteName } from '@chart/diagram';

export const PaletteLabels: Record<PaletteName, string> = {
	default: 'Default',
	grey: 'Grey',
	red: 'Red',
	orange: 'Orange',
	yellow: 'Yellow',
	green: 'Green',
	teal: 'Teal',
	blue: 'Blue',
	purple: 'Purple',
	pink: 'Pink',
};

/** Not in the palette, because it stays white in both themes. */
export const White = '#ffffff';

export function isHexColour(colour: Colour | undefined): colour is `#${string}` {
	return colour?.startsWith('#') ?? false;
}

export function colourName(colour: Colour | undefined): string {
	if (colour === undefined) return PaletteLabels.default;
	if (colour === 'none') return 'None';
	if (colour.toLowerCase() === White) return 'White';
	return isHexColour(colour) ? colour.toLowerCase() : PaletteLabels[colour as PaletteName];
}

/** Accepts a colour with or without its #, and the three-digit short form. */
export function parseHexColour(typed: string): `#${string}` | null {
	const digits = typed.trim().replace(/^#/, '').toLowerCase();
	if (/^[0-9a-f]{6}$/.test(digits)) return `#${digits}`;
	if (/^[0-9a-f]{3}$/.test(digits)) return `#${[...digits].map((digit) => digit + digit).join('')}`;
	return null;
}
