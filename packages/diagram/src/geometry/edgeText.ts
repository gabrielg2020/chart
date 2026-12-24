import type { ChartEdge } from '../model/schema.ts';
import type { EdgeRoute } from '../routing/types.ts';
import { LineHeight, measureText, type TextFont, wrapText } from '../text/measure.ts';
import type { Rect } from './rect.ts';

export const EdgeTextWidth = 200;

export interface EdgeTextLayout {
	/** The full room for the text, centred on the label point. */
	area: Rect;
	font: TextFont;
	lines: string[];
	/** What the letters cover, or null for a line without text. */
	covers: Rect | null;
}

/** Size of the text on a line, wherever it ends up. Zero for a line without text. */
export function edgeTextSize(edge: ChartEdge): { width: number; height: number } {
	const { font, lines } = edgeLines(edge);
	return {
		width: Math.max(0, ...lines.map((line) => measureText(line, font))),
		height: lines.length * font.fontSize * LineHeight,
	};
}

export function edgeTextFont({ style }: ChartEdge): TextFont {
	return {
		fontSize: style.fontSize ?? 13,
		bold: style.bold ?? false,
		italic: style.italic ?? false,
	};
}

function edgeLines(edge: ChartEdge): { font: TextFont; lines: string[] } {
	const font = edgeTextFont(edge);
	return { font, lines: edge.text.trim() === '' ? [] : wrapText(edge.text, EdgeTextWidth, font) };
}

function centredOn(route: EdgeRoute, width: number, height: number): Rect {
	return {
		x: route.labelPoint.x - width / 2,
		y: route.labelPoint.y - height / 2,
		width,
		height,
	};
}

export function edgeTextLayout(edge: ChartEdge, route: EdgeRoute): EdgeTextLayout {
	const { font, lines } = edgeLines(edge);
	const size = edgeTextSize(edge);
	const height = Math.max(size.height, font.fontSize * LineHeight);
	return {
		area: centredOn(route, EdgeTextWidth, height),
		font,
		lines,
		covers: lines.length > 0 ? centredOn(route, size.width, size.height) : null,
	};
}
