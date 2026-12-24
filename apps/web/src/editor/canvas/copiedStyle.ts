import {
	type ChartEdge,
	type ChartNode,
	EdgeStyleSchema,
	type Id,
	NodeStyleSchema,
	type Page,
	patchEdges,
	patchNodes,
} from '@chart/diagram';
import { createStore } from 'zustand/vanilla';

type LineLook = Pick<ChartEdge, 'style' | 'routing' | 'startMarker' | 'endMarker'>;

/** How a shape and a line look, taken from either or both. */
export interface CopiedStyle {
	node: ChartNode['style'] | null;
	edge: LineLook | null;
}

/** Kept for as long as the app is open, so that it works from one chart to another. */
export const copiedStyle = createStore<CopiedStyle>(() => ({ node: null, edge: null }));

/** Takes the look of the first shape and the first line. */
export function copyStyleOf([node]: readonly ChartNode[], [edge]: readonly ChartEdge[]): void {
	copiedStyle.setState({
		node: node?.style ?? null,
		edge: edge
			? {
					style: edge.style,
					routing: edge.routing,
					startMarker: edge.startMarker,
					endMarker: edge.endMarker,
				}
			: null,
	});
}

/** Every field, with null for those not set, which puts them back to their default. */
function wholeStyle<Style extends object>(
	fields: Record<keyof Style, unknown>,
	style: Style,
): { [Field in keyof Style]-?: NonNullable<Style[Field]> | null } {
	const names = Object.keys(fields) as (keyof Style)[];
	return Object.fromEntries(names.map((name) => [name, style[name] ?? null])) as {
		[Field in keyof Style]-?: NonNullable<Style[Field]> | null;
	};
}

/** Makes shapes look like the copied shape, and lines like the copied line. */
export function pasteStyleOnto(page: Page, ids: Iterable<Id>, { node, edge }: CopiedStyle): Page {
	const targets = [...ids];
	const shapes = node
		? patchNodes(page, targets, { style: wholeStyle(NodeStyleSchema.shape, node) })
		: page;
	if (!edge) return shapes;
	return patchEdges(shapes, targets, {
		...edge,
		style: wholeStyle(EdgeStyleSchema.shape, edge.style),
	});
}
