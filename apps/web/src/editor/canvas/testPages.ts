import type { Chart } from '@chart/contract';
import {
	type ChartEdge,
	type ChartNode,
	createDocument,
	createEdge,
	createNode,
	createPage,
	nodeEndpoint,
	type Page,
} from '@chart/diagram';

/** Small charts for the tests in this folder. */
export function box(id: string, x: number, y: number, more: Partial<ChartNode> = {}): ChartNode {
	return createNode({ id, shape: 'general.rectangle', x, y, width: 100, height: 60, ...more });
}

export function container(
	id: string,
	x: number,
	y: number,
	more: Partial<ChartNode> = {},
): ChartNode {
	return box(id, x, y, { shape: 'general.container', width: 400, height: 300, ...more });
}

export function line(
	id: string,
	from: string,
	to: string,
	more: Partial<ChartEdge> = {},
): ChartEdge {
	return createEdge({ id, source: nodeEndpoint(from), target: nodeEndpoint(to), ...more });
}

export function pageOf(nodes: ChartNode[], edges: ChartEdge[] = []): Page {
	return createPage({
		id: 'page',
		nodes: Object.fromEntries(nodes.map((node, z) => [node.id, { ...node, z }])),
		edges: Object.fromEntries(edges.map((edge, z) => [edge.id, { ...edge, z }])),
	});
}

export function chartOf(page: Page): Chart {
	return {
		id: 'chart',
		title: 'Sample',
		folder: null,
		revision: 1,
		nodeCount: 0,
		edgeCount: 0,
		createdAt: '2026-01-01T00:00:00.000Z',
		updatedAt: '2026-01-01T00:00:00.000Z',
		deletedAt: null,
		lastEditedBy: { kind: 'owner', name: 'You' },
		shared: false,
		document: createDocument([page]),
	};
}
