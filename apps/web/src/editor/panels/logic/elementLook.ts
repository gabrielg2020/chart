import {
	type ChartEdge,
	type ChartNode,
	type Colour,
	nodeTextLayout,
	resolveEdgeLook,
	resolveNodeLook,
	type StrokeStyle,
	type Theme,
} from '@chart/diagram';

/** How something is drawn right now, with the defaults filled in, and the colours it was given. */
export interface ElementLook {
	chosen: { stroke: Colour | undefined; text: Colour | undefined };
	stroke: string;
	text: string;
	strokeWidth: number;
	strokeStyle: StrokeStyle;
	opacity: number;
	fontSize: number;
	bold: boolean;
	italic: boolean;
}

export interface NodeLookDetails extends ElementLook {
	chosenFill: Colour | undefined;
	fill: string;
	cornerRadius: number;
	align: 'left' | 'centre' | 'right';
	verticalAlign: 'top' | 'middle' | 'bottom';
}

const defaultEdgeFontSize = 13;
const alignments = { start: 'left', middle: 'centre', end: 'right' } as const;

function chosenColours(element: ChartNode | ChartEdge): ElementLook['chosen'] {
	return { stroke: element.style.stroke, text: element.style.textColour };
}

/** The part of an element that a colour goes on. */
export type ColouredPart = 'fill' | 'stroke' | 'text';

/** The colour a part has when nobody has picked one for it. */
export function defaultColour(
	element: ChartNode | ChartEdge,
	part: ColouredPart,
	theme: Theme,
): string {
	const cleared = { [part === 'text' ? 'textColour' : part]: undefined };
	if ('shape' in element) {
		return resolveNodeLook({ ...element, style: { ...element.style, ...cleared } }, theme)[part];
	}
	const look = resolveEdgeLook({ ...element, style: { ...element.style, ...cleared } }, theme);
	return part === 'fill' ? 'none' : look[part];
}

export function lookOfNode(node: ChartNode, theme: Theme): NodeLookDetails {
	const look = resolveNodeLook(node, theme);
	const { font, anchor, verticalAlign } = nodeTextLayout(node);
	return {
		...look,
		chosen: chosenColours(node),
		chosenFill: node.style.fill,
		opacity: node.style.opacity ?? 1,
		fontSize: font.fontSize,
		bold: font.bold,
		italic: font.italic,
		align: alignments[anchor],
		verticalAlign,
	};
}

export function lookOfEdge(edge: ChartEdge, theme: Theme): ElementLook {
	const { style } = edge;
	return {
		chosen: chosenColours(edge),
		...resolveEdgeLook(edge, theme),
		strokeStyle: style.strokeStyle ?? 'solid',
		opacity: style.opacity ?? 1,
		fontSize: style.fontSize ?? defaultEdgeFontSize,
		bold: style.bold ?? false,
		italic: style.italic ?? false,
	};
}
