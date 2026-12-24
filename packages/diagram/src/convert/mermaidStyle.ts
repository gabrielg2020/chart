import type { EdgeStyle, NodeStyle } from '../model/schema.ts';
import { parseCssColour } from './colours.ts';

const mostRules = 50;

export type MermaidStyle = ReadonlyMap<string, string>;

/** Splits on commas that are not inside brackets, as in `fill:rgb(1,2,3),stroke:red`. */
export function parseMermaidStyle(source: string): Map<string, string> {
	const style = new Map<string, string>();
	let depth = 0;
	let start = 0;
	const add = (end: number): void => {
		const part = source.slice(start, end);
		const colon = part.indexOf(':');
		if (colon > 0 && style.size < mostRules)
			style.set(part.slice(0, colon).trim().toLowerCase(), part.slice(colon + 1).trim());
		start = end + 1;
	};
	for (let index = 0; index < source.length; index += 1) {
		const character = source[index];
		if (character === '(') depth += 1;
		else if (character === ')') depth = Math.max(0, depth - 1);
		else if ((character === ',' || character === ';') && depth === 0) add(index);
	}
	add(source.length);
	return style;
}

function readNumber(value: string | undefined, least: number, most: number): number | undefined {
	const number = Number.parseFloat(value ?? '');
	return Number.isFinite(number) ? Math.min(most, Math.max(least, number)) : undefined;
}

function readColour(value: string | undefined): string | undefined {
	return (value && parseCssColour(value.replace(/\s*!important$/, ''))) || undefined;
}

function dropUndefined<T extends object>(style: T): T {
	return Object.fromEntries(Object.entries(style).filter(([, value]) => value !== undefined)) as T;
}

function readShared(source: MermaidStyle): EdgeStyle {
	const textColour = readColour(source.get('color'));
	const dashes = source.get('stroke-dasharray');
	const firstDash = Number.parseFloat(dashes ?? '');
	const weight = source.get('font-weight');
	return {
		stroke: readColour(source.get('stroke')),
		strokeWidth: readNumber(source.get('stroke-width'), 0, 20),
		strokeStyle: firstDash > 0 ? (firstDash <= 2 ? 'dotted' : 'dashed') : undefined,
		textColour: textColour === 'none' ? undefined : textColour,
		fontSize: readNumber(source.get('font-size'), 6, 200),
		bold: weight === 'bold' || Number.parseInt(weight ?? '', 10) >= 600 || undefined,
		italic: source.get('font-style') === 'italic' || undefined,
		opacity: readNumber(source.get('opacity'), 0, 1),
	};
}

export function readNodeStyle(source: MermaidStyle): NodeStyle {
	return dropUndefined({
		...readShared(source),
		fill: readColour(source.get('fill') ?? source.get('background-color')),
		cornerRadius: readNumber(source.get('rx'), 0, 200),
	});
}

export function readEdgeStyle(source: MermaidStyle): EdgeStyle {
	const style = readShared(source);
	return dropUndefined({
		...style,
		stroke: style.stroke === 'none' ? undefined : style.stroke,
		strokeWidth: style.strokeWidth === undefined ? undefined : Math.max(0.5, style.strokeWidth),
	});
}

const mostClasses = 50;

/** Puts class names at the end of a list, which only keeps the last of a great many. */
export function addClasses(classes: string[], names: string): void {
	classes.push(...names.split(',', mostClasses).filter(Boolean));
	if (classes.length > mostClasses) classes.splice(0, classes.length - mostClasses);
}
