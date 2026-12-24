import { edgeTextLayout } from '../geometry/edgeText.ts';
import { rectanglePath } from '../geometry/outline.ts';
import type { Rect } from '../geometry/rect.ts';
import type { ChartEdge, EdgeStyle } from '../model/schema.ts';
import type { EdgeRoute } from '../routing/types.ts';
import { Baseline, LineHeight, measureText, type TextFont } from '../text/measure.ts';
import { isHex, isNamed, PaletteSwatches, readableTint, resolveColour, Themes } from './colours.ts';
import { markerPrimitives } from './markers.ts';
import { DefaultStrokeWidth } from './nodeLook.ts';
import { dashPattern, withOpacity } from './nodeScene.ts';
import { HaloWidth } from './svg.ts';
import type { PathPrimitive, Primitive, TextArea, Theme } from './types.ts';

/** Height of a capital, as a multiple of the font size. */
const capHeight = 0.7;
const patchMargin = HaloWidth / 2;

export interface EdgeLook {
	stroke: string;
	strokeWidth: number;
	text: string;
}

export function resolveEdgeLook(edge: ChartEdge, theme: Theme): EdgeLook {
	const { style } = edge;
	return {
		stroke: resolveColour(style.stroke, 'stroke', theme, Themes[theme].line),
		strokeWidth: style.strokeWidth ?? DefaultStrokeWidth,
		text: resolveColour(style.textColour, 'text', theme, defaultTextColour(style, theme)),
	};
}

/** Text takes after its line, so it is clear which one it belongs to. */
function defaultTextColour({ stroke }: EdgeStyle, theme: Theme): string {
	const { canvas, inkSoft } = Themes[theme];
	if (stroke === undefined || stroke === 'default') return inkSoft;
	if (isNamed(stroke)) return PaletteSwatches[stroke][theme].text;
	return isHex(stroke) ? readableTint(stroke, canvas) : inkSoft;
}

/** `background` is the colour behind the text, from `backgroundAt`. The canvas unless given. */
export function edgeScene(
	edge: ChartEdge,
	route: EdgeRoute,
	theme: Theme,
	background: string = Themes[theme].canvas,
): { line: PathPrimitive[]; label: Primitive[] } {
	const look = resolveEdgeLook(edge, theme);
	const { opacity } = edge.style;
	return {
		line: look.stroke === 'none' ? [] : withOpacity(lineScene(edge, route, look, theme), opacity),
		label:
			look.text === 'none' ? [] : withOpacity(labelScene(edge, route, look, background), opacity),
	};
}

function lineScene(
	edge: ChartEdge,
	route: EdgeRoute,
	look: EdgeLook,
	theme: Theme,
): PathPrimitive[] {
	const start = route.points[0];
	const end = route.points.at(-1);
	const dash = dashPattern(edge.style.strokeStyle ?? 'solid', look.strokeWidth);
	const style = { ...look, canvas: Themes[theme].canvas };
	return [
		{
			type: 'path',
			d: route.path,
			fill: 'none',
			stroke: look.stroke,
			strokeWidth: look.strokeWidth,
			...(dash ? { dash } : {}),
		},
		...(start ? markerPrimitives(edge.startMarker, start, route.startDirection, style) : []),
		...(end ? markerPrimitives(edge.endMarker, end, route.endDirection, style) : []),
	];
}

/** Covers the strip behind each line of text, or the line shows through between the letters. */
function patchPath(lines: string[], route: EdgeRoute, covers: Rect, font: TextFont): string {
	const { fontSize } = font;
	const strips = lines.map((text, index) => {
		const width = measureText(text, font);
		const baseline = covers.y + (index * LineHeight + Baseline) * fontSize;
		const top = baseline - capHeight * fontSize - patchMargin;
		const isLast = index === lines.length - 1;
		const below = isLast ? 0 : (LineHeight - capHeight) * fontSize;
		const strip = {
			x: route.labelPoint.x - width / 2 - patchMargin,
			y: top,
			width: width + patchMargin * 2,
			height: baseline + below + patchMargin - top,
		};
		return rectanglePath(strip, patchMargin);
	});
	return strips.join('');
}

function labelScene(
	edge: ChartEdge,
	route: EdgeRoute,
	look: EdgeLook,
	background: string,
): Primitive[] {
	const { font, lines, covers } = edgeTextLayout(edge, route);
	if (!covers) return [];
	return [
		{
			type: 'path',
			d: patchPath(lines, route, covers, font),
			fill: background,
			stroke: 'none',
			strokeWidth: 0,
		},
		{
			type: 'text',
			lines: lines.map((text, index) => ({
				text,
				x: route.labelPoint.x,
				y: covers.y + (index * LineHeight + Baseline) * font.fontSize,
			})),
			anchor: 'middle',
			fontSize: font.fontSize,
			fontWeight: font.bold ? 600 : 400,
			italic: font.italic,
			fill: look.text,
			halo: background,
		},
	];
}

/** Where to put the text box while the text of a line is being edited. */
export function edgeTextArea(edge: ChartEdge, route: EdgeRoute, theme: Theme): TextArea {
	const { area, font } = edgeTextLayout(edge, route);
	return {
		...area,
		anchor: 'middle',
		verticalAlign: 'middle',
		fontSize: font.fontSize,
		fontWeight: font.bold ? 600 : 400,
		italic: font.italic,
		fill: resolveEdgeLook(edge, theme).text,
	};
}
