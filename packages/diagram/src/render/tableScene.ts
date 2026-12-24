import type { TableLayout, TableRow } from '../geometry/table.ts';
import { Baseline, LineHeight, type TextFont } from '../text/measure.ts';
import type { PathPrimitive, Primitive, TextPrimitive } from './types.ts';

interface TableColours {
	body: string;
	header: string;
	headerText: string;
	text: string;
	softText: string;
	stroke: string;
	strokeWidth: number;
	dash?: string;
}

interface TableOutline {
	whole: string;
	/** The header band, following the rounded corners at the top. */
	header: string;
}

function baselineIn(row: { y: number; height: number }, fontSize: number): number {
	return row.y + (row.height - fontSize * LineHeight) / 2 + fontSize * (Baseline - 0.03);
}

export function tableScene(
	table: TableLayout,
	outline: TableOutline,
	font: TextFont,
	colours: TableColours,
	titleAnchor: TextPrimitive['anchor'],
): Primitive[] {
	const { header, rows } = table;
	const right = header.x + header.width;
	const hasStroke = colours.stroke !== 'none' && colours.strokeWidth > 0;
	const rule = (y: number, opacity?: number): PathPrimitive => ({
		type: 'path',
		d: `M${header.x} ${y}H${right}`,
		fill: 'none',
		stroke: colours.stroke,
		strokeWidth: opacity === undefined ? colours.strokeWidth : 1,
		...(opacity === undefined ? {} : { opacity }),
	});
	const scene: Primitive[] = [];
	const paint = (d: string, fill: string): void => {
		if (fill !== 'none') scene.push({ type: 'path', d, fill, stroke: 'none', strokeWidth: 0 });
	};
	paint(outline.whole, colours.body);
	paint(rows.length === 0 ? outline.whole : outline.header, colours.header);
	if (hasStroke) {
		if (rows.length > 0) scene.push(rule(header.y + header.height));
		rows.forEach((row, index) => {
			if (row.kind === 'divider') scene.push(rule(row.y + row.height / 2));
			else if (index > 0 && !table.hasDividers) scene.push(rule(row.y, 0.2));
		});
		scene.push({
			type: 'path',
			d: outline.whole,
			fill: 'none',
			stroke: colours.stroke,
			strokeWidth: colours.strokeWidth,
			...(colours.dash ? { dash: colours.dash } : {}),
		});
	}
	const base = { type: 'text', fontSize: font.fontSize, italic: font.italic } as const;
	if (table.title !== '') {
		const x = {
			start: table.nameX,
			middle: header.x + header.width / 2,
			end: right - (table.nameX - header.x),
		}[titleAnchor];
		scene.push({
			...base,
			lines: [{ text: table.title, x, y: baselineIn(header, font.fontSize) }],
			anchor: titleAnchor,
			fontWeight: 600,
			fill: colours.headerText,
		});
	}
	const column = (
		x: number,
		fill: string,
		textOf: (row: TableRow) => string,
		kind: TableRow['kind'] = 'row',
	): void => {
		const lines = rows
			.filter((row) => row.kind === kind && textOf(row) !== '')
			.map((row) => ({ text: textOf(row), x, y: baselineIn(row, font.fontSize) }));
		if (lines.length === 0) return;
		scene.push({
			...base,
			lines,
			anchor: 'start',
			fontWeight: font.bold ? 600 : 400,
			fill,
		});
	};
	column(table.nameX, colours.text, (row) => row.name);
	column(table.detailX, colours.softText, (row) => row.detail);
	column(table.nameX, colours.softText, (row) => row.name, 'more');
	return scene;
}
