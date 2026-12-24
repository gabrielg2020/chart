import { type FaceName, getFace } from './metrics.ts';

export interface TextFont {
	fontSize: number;
	bold: boolean;
	italic: boolean;
}

/** The font every chart is drawn in, with what to fall back on for letters it lacks. */
export const FontFamily = 'IBM Plex Sans';
export const FontStack = "'IBM Plex Sans', 'Helvetica Neue', Arial, sans-serif";

/** Distance between lines, as a multiple of the font size. */
export const LineHeight = 1.3;
/** Distance from the top of a line to its baseline, as a multiple of the font size. */
export const Baseline = 1.025;

const forbiddenCharacters = /[\p{Cc}\p{Cs}\ufffe\uffff]/gu;
const maxCachedWraps = 10_000;
const wrapCache = new Map<string, string[]>();
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

function faceName(font: TextFont): FaceName {
	if (font.bold) return font.italic ? 'boldItalic' : 'bold';
	return font.italic ? 'italic' : 'regular';
}

/** Splits text into its own lines and drops characters that cannot be drawn. */
export function textLines(text: string): string[] {
	return text
		.replaceAll('\t', '    ')
		.split(/\r\n|[\n\r\u2028\u2029]/)
		.map((line) => line.replace(forbiddenCharacters, ''));
}

/** Width of the text on one line, in page units. */
export function measureText(text: string, font: TextFont): number {
	const line = text.includes('\t') ? text.replaceAll('\t', '    ') : text;
	return getFace(faceName(font)).measure(line) * font.fontSize;
}

/** Breaks text into lines that fit. The result is shared between calls, so it is frozen. */
export function wrapText(text: string, maxWidth: number, font: TextFont): string[] {
	const width = Math.max(1, Math.round(maxWidth * 100) / 100);
	const key = `${faceName(font)} ${font.fontSize} ${width} ${text}`;
	const cached = wrapCache.get(key);
	if (cached) return cached;
	const limit = width / font.fontSize + 1e-6;
	const face = getFace(faceName(font));
	const measure = (value: string): number => face.measure(value);
	const lines = textLines(text).flatMap((line) => wrapLine(line, limit, measure));
	Object.freeze(lines);
	if (wrapCache.size >= maxCachedWraps) wrapCache.clear();
	wrapCache.set(key, lines);
	return lines;
}

/** Shortens text to one line that fits, ending it with an ellipsis. */
export function truncateText(text: string, maxWidth: number, font: TextFont): string {
	if (measureText(text, font) <= maxWidth + 1e-6) return text;
	const face = getFace(faceName(font));
	const letters = splitLetters(text);
	const fitting = countFitting(letters, maxWidth / font.fontSize, (value) =>
		face.measure(`${value.trimEnd()}…`),
	);
	return `${letters.slice(0, fitting).join('').trimEnd()}…`;
}

type Measure = (text: string) => number;

function wrapLine(line: string, limit: number, measure: Measure): string[] {
	if (measure(line) <= limit) return [line.trimEnd()];
	const lines: string[] = [];
	let current = '';
	for (const [, space = '', word = ''] of line.matchAll(/(\s*)(\S*)/g)) {
		if (word === '') break;
		const isFirst = lines.length === 0 && current === '';
		const candidate = current === '' && !isFirst ? word : current + space + word;
		if (measure(candidate) <= limit) {
			current = candidate;
			continue;
		}
		if (current !== '') lines.push(current);
		const indent = isFirst && measure(space) < limit / 2 ? space : '';
		const pieces = breakWord(indent + word, limit, measure);
		current = pieces.pop() as string;
		lines.push(...pieces);
	}
	lines.push(current);
	return lines;
}

/** Cuts a word that is too long for a line, after punctuation if it can and anywhere if not. */
function breakWord(word: string, limit: number, measure: Measure): string[] {
	const pieces: string[] = [];
	let rest = word;
	while (measure(rest) > limit) {
		const letters = splitLetters(rest);
		const fitting = countFitting(letters, limit, measure);
		const head = letters.slice(0, fitting).join('');
		const cut = preferredCut(head, rest) ?? head.length;
		pieces.push(rest.slice(0, cut));
		rest = rest.slice(cut);
	}
	if (rest !== '') pieces.push(rest);
	return pieces;
}

function splitLetters(text: string): string[] {
	if (/^[\x20-\x7e]*$/.test(text)) return [...text];
	return Array.from(segmenter.segment(text), (part) => part.segment);
}

/** At least one letter, or a narrow box would never finish. */
function countFitting(letters: string[], limit: number, measure: Measure): number {
	let low = 1;
	let high = letters.length - 1;
	while (low < high) {
		const middle = Math.ceil((low + high) / 2);
		if (measure(letters.slice(0, middle).join('')) <= limit) low = middle;
		else high = middle - 1;
	}
	return Math.max(1, low);
}

function preferredCut(head: string, whole: string): number | null {
	const smallestUseful = head.length * 0.3;
	const lastMatch = (pattern: RegExp): number | null => {
		let found: number | null = null;
		for (const match of whole.slice(0, head.length + 1).matchAll(pattern)) {
			const end = match.index + match[0].length;
			if (end <= head.length && end >= smallestUseful) found = end;
		}
		return found;
	};
	return lastMatch(/[^\s\-/._:][-/._:]+(?![-/._:])/g) ?? lastMatch(/\p{Ll}(?=\p{Lu})/gu);
}
