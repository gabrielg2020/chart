import type { ChartNode } from '../model/schema.ts';
import {
	LineHeight,
	measureText,
	type TextFont,
	textLines,
	truncateText,
} from '../text/measure.ts';
import type { Rect } from './rect.ts';

export interface TableRow {
	kind: 'row' | 'divider' | 'more';
	y: number;
	height: number;
	name: string;
	detail: string;
}

export interface TableLayout {
	title: string;
	header: Rect;
	rows: TableRow[];
	nameX: number;
	detailX: number;
	/** Rows split up by dividers need no hairlines of their own. */
	hasDividers: boolean;
}

const padding = 10;
const columnGap = 14;
const headerRoom = 16;
const rowRoom = 9;
const dividerHeight = 9;
const mostStretch = 1.25;

interface ParsedRow {
	isDivider: boolean;
	name: string;
	detail: string;
}

/** Splits `name: type`, leaving colons inside brackets, `::` and web addresses alone. */
function parseRow(line: string): ParsedRow {
	if (/^\s*-{3,}\s*$/.test(line)) return { isDivider: true, name: '', detail: '' };
	let depth = 0;
	for (let index = 1; index < line.length; index += 1) {
		const character = line[index] as string;
		if ('([{<'.includes(character)) depth += 1;
		else if (')]}>'.includes(character)) depth = Math.max(0, depth - 1);
		else if (character === ':' && depth === 0 && isSeparator(line, index)) {
			return {
				isDivider: false,
				name: line.slice(0, index).trimEnd(),
				detail: line.slice(index + 1).trim(),
			};
		}
	}
	return { isDivider: false, name: line.trimEnd(), detail: '' };
}

function isSeparator(line: string, index: number): boolean {
	return !/[:/]/.test(line[index + 1] ?? '') && line[index - 1] !== ':' && !/^\s*\d/.test(line);
}

function parseTable(text: string): { title: string; rows: ParsedRow[] } {
	const [title = '', ...lines] = textLines(text);
	while (lines.at(-1)?.trim() === '') lines.pop();
	return { title: title.trim(), rows: lines.map(parseRow) };
}

function naturalHeights(rows: ParsedRow[], font: TextFont): { header: number; rows: number[] } {
	const line = font.fontSize * LineHeight;
	return {
		header: line + headerRoom,
		rows: rows.map((row) => (row.isDivider ? dividerHeight : line + rowRoom)),
	};
}

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

/** The size at which every row of a table shows in full. */
export function tableNaturalSize(text: string, font: TextFont): { width: number; height: number } {
	const { title, rows } = parseTable(text);
	const heights = naturalHeights(rows, font);
	const { names, details } = columnWidths(rows, font);
	const columns = names + (details > 0 ? columnGap + details : 0);
	const titleWidth = measureText(title, { ...font, bold: true });
	const wholeRows = rows.filter(({ detail }) => detail === '');
	const widestRow = Math.max(0, ...wholeRows.map(({ name }) => measureText(name, font)));
	return {
		width: Math.ceil(Math.max(columns, titleWidth, widestRow) + padding * 2),
		height: Math.ceil(heights.header + sum(heights.rows)),
	};
}

function columnWidths(rows: ParsedRow[], font: TextFont): { names: number; details: number } {
	const withDetail = rows.filter((row) => row.detail !== '');
	const measured = withDetail.length > 0 ? withDetail : rows;
	return {
		names: Math.max(0, ...measured.map((row) => measureText(row.name, font))),
		details: Math.max(0, ...withDetail.map((row) => measureText(row.detail, font))),
	};
}

export function layoutTable(node: ChartNode, font: TextFont): TableLayout {
	const { title, rows } = parseTable(node.text);
	const natural = naturalHeights(rows, font);
	const line = font.fontSize * LineHeight;
	const smallestScale = (line + 2) / (line + rowRoom);
	const wanted = node.height / (natural.header + sum(natural.rows));
	const scale = Math.min(mostStretch, Math.max(smallestScale, wanted));
	const headerHeight =
		rows.length === 0 ? node.height : Math.min(node.height, natural.header * scale);
	const available = node.width - padding * 2;
	const columns = columnWidths(rows, font);
	const hasDetails = columns.details > 0;
	const details = hasDetails
		? Math.min(columns.details, Math.max(available - columnGap - columns.names, available * 0.4))
		: 0;
	const names = hasDetails ? Math.max(1, available - columnGap - details) : available;
	const detailStart = Math.min(names, Math.max(columns.names, available * 0.42));

	const placed: TableRow[] = [];
	const bottom = node.y + node.height;
	let y = node.y + headerHeight;
	for (const [index, row] of rows.entries()) {
		const height = (natural.rows[index] as number) * scale;
		const roomForMore = index === rows.length - 1 ? 0 : line + 2;
		if (y + height + roomForMore > bottom + 0.5) {
			const hidden = rows.slice(index).filter((candidate) => !candidate.isDivider).length;
			if (hidden > 0 && y + line <= bottom + 0.5) {
				const name = truncateText(`+ ${hidden} more`, available, font);
				placed.push({ kind: 'more', y, height: bottom - y, name, detail: '' });
			}
			break;
		}
		placed.push({
			kind: row.isDivider ? 'divider' : 'row',
			y,
			height,
			name: truncateText(row.name, row.detail === '' ? available : detailStart, font),
			detail: truncateText(row.detail, available - detailStart - columnGap, font),
		});
		y += height;
	}
	return {
		title: truncateText(title, available, { ...font, bold: true }),
		header: { x: node.x, y: node.y, width: node.width, height: headerHeight },
		rows: placed,
		nameX: node.x + padding,
		detailX: node.x + padding + detailStart + columnGap,
		hasDividers: rows.some((row) => row.isDivider),
	};
}
