import { createEdge, createNode, createPage, nodeEndpoint } from '../model/create.ts';
import type { ChartEdge, ChartNode, Id, Page } from '../model/schema.ts';

type Place = [x: number, y: number, width: number, height: number];

export function box(
	id: Id,
	[x, y, width, height]: Place,
	fields: Partial<ChartNode> = {},
): ChartNode {
	return createNode({ shape: 'general.rectangle', id, x, y, width, height, ...fields });
}

export function frame(id: Id, place: Place, fields: Partial<ChartNode> = {}): ChartNode {
	return box(id, place, { shape: 'general.container', ...fields });
}

export function line(
	id: Id,
	source: Id | [x: number, y: number],
	target: Id | [x: number, y: number],
	fields: Partial<ChartEdge> = {},
): ChartEdge {
	const [start, end] = [source, target].map((at) =>
		typeof at === 'string' ? nodeEndpoint(at) : ({ type: 'point', x: at[0], y: at[1] } as const),
	) as [ChartEdge['source'], ChartEdge['target']];
	return createEdge({ id, source: start, target: end, ...fields });
}

export function pageOf(nodes: ChartNode[], edges: ChartEdge[] = []): Page {
	return createPage({
		id: 'page',
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	});
}

export function nodeIn(page: Page, id: Id): ChartNode {
	const node = page.nodes[id];
	if (!node) throw new TypeError(`No node ${id}`);
	return node;
}

export function edgeIn(page: Page, id: Id): ChartEdge {
	const edge = page.edges[id];
	if (!edge) throw new TypeError(`No edge ${id}`);
	return edge;
}

/** Left, top, width and height, for comparing at a glance. */
export function placeOf(page: Page, id: Id): Place {
	const { x, y, width, height } = nodeIn(page, id);
	return [x, y, width, height];
}
