import { readFile, writeFile } from 'node:fs/promises';
import { create, type Font } from 'fontkit';

/** Letters that are kerned against each other: Latin with accents, and the punctuation around it. */
const KernedRanges = [
	[0x20, 0x7e],
	[0xa0, 0x17f],
	[0x2013, 0x2014],
	[0x2018, 0x201e],
	[0x2026, 0x2026],
] as const;

const Faces = {
	regular: 'IBMPlexSans-Regular',
	italic: 'IBMPlexSans-Italic',
	bold: 'IBMPlexSans-SemiBold',
	boldItalic: 'IBMPlexSans-SemiBoldItalic',
} as const;

interface FaceMetrics {
	/** Runs of neighbouring code points: the first one, then the width of each. */
	widths: [first: number, ...widths: number[]][];
	/** Characters that kern alike, by the side of the pair they are on. */
	left: string[];
	right: string[];
	/** For each left class, right class and adjustment in turn. */
	kerning: number[][];
}

function advance(font: Font, codePoint: number): number {
	return Math.round(font.glyphForCodePoint(codePoint).advanceWidth);
}

function widthRuns(font: Font): FaceMetrics['widths'] {
	const runs: FaceMetrics['widths'] = [];
	let expected = -1;
	for (const codePoint of [...font.characterSet].sort((a, b) => a - b)) {
		if (codePoint < 0x20 || codePoint > 0xfffd) continue;
		if (codePoint === expected) runs.at(-1)?.push(advance(font, codePoint));
		else runs.push([codePoint, advance(font, codePoint)]);
		expected = codePoint + 1;
	}
	return runs;
}

function groupByRow(characters: string[], rows: string[]): { classes: string[]; first: number[] } {
	const indexByRow = new Map<string, number>();
	const classes: string[] = [];
	const first: number[] = [];
	characters.forEach((character, index) => {
		const row = rows[index] as string;
		if (/^[0,]*$/.test(row)) return;
		const known = indexByRow.get(row);
		if (known === undefined) {
			indexByRow.set(row, classes.length);
			classes.push(character);
			first.push(index);
		} else classes[known] += character;
	});
	return { classes, first };
}

function kerning(font: Font): Omit<FaceMetrics, 'widths'> {
	const supported = new Set(font.characterSet);
	const characters = KernedRanges.flatMap(([from, to]) =>
		Array.from({ length: to - from + 1 }, (_, index) => from + index),
	)
		.filter((codePoint) => supported.has(codePoint))
		.map((codePoint) => String.fromCodePoint(codePoint));
	const widths = characters.map((character) => advance(font, character.codePointAt(0) as number));
	const table = characters.map((left, row) =>
		characters.map((right, column) => {
			const together = font.layout(left + right).advanceWidth;
			return Math.round(together - (widths[row] as number) - (widths[column] as number));
		}),
	);
	const left = groupByRow(
		characters,
		table.map((row) => row.join()),
	);
	const right = groupByRow(
		characters,
		characters.map((_, column) => table.map((row) => row[column]).join()),
	);
	return {
		left: left.classes,
		right: right.classes,
		kerning: left.first.map((row) =>
			right.first.flatMap((column, index) => {
				const value = table[row]?.[column] ?? 0;
				return value === 0 ? [] : [index, value];
			}),
		),
	};
}

const root = new URL('..', import.meta.url);
const metrics: Record<string, FaceMetrics> = {};
for (const [name, file] of Object.entries(Faces)) {
	const font = create(await readFile(new URL(`fonts/${file}.ttf`, root))) as Font;
	metrics[name] = { widths: widthRuns(font), ...kerning(font) };
}
await writeFile(new URL('src/generated/fontMetrics.json', root), `${JSON.stringify(metrics)}\n`);
