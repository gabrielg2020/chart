const DarkCanvas = '#0f1929';
const White = '#ffffff';
const Ink = '#14181f';
const TileSize = 56;
const GlyphSize = 32;

function luminance(colour: string): number {
	const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
		const channel = Number.parseInt(colour.slice(start, start + 2), 16) / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrast(first: string, second: string): number {
	const [high = 0, low = 0] = [luminance(first), luminance(second)].sort((a, b) => b - a);
	return (high + 0.05) / (low + 0.05);
}

function tile(path: string, background: string, glyph: string): string {
	const inset = (TileSize - GlyphSize) / 2;
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${TileSize} ${TileSize}"><rect width="${TileSize}" height="${TileSize}" rx="12" fill="${background}"/><path transform="translate(${inset} ${inset}) scale(${GlyphSize / 24})" fill="${glyph}" d="${path}"/></svg>`;
}

/** Puts a one-colour logo on a rounded tile, with a white tile for dark brands on the dark canvas. */
export function brandTiles(path: string, hex: string): { light: string; dark: string | null } {
	const colour = `#${hex}`;
	const glyph = contrast(White, colour) >= 1.9 ? White : Ink;
	return {
		light: tile(path, colour, glyph),
		dark: contrast(DarkCanvas, colour) < 2 ? tile(path, White, colour) : null,
	};
}
