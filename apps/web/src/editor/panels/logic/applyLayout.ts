import type { Page } from '@chart/diagram';

/**
 * Takes the arrangement from a tidied copy of the page and nothing else, so anything that changed
 * while it was being worked out is kept.
 */
export function applyLayout(page: Page, tidied: Page): Page {
	const nodes = Object.values(page.nodes).map((node) => {
		const placed = tidied.nodes[node.id];
		if (!placed) return node;
		const { x, y, width, height } = placed;
		return { ...node, x, y, width, height };
	});
	const edges = Object.values(page.edges).map((edge) => {
		const placed = tidied.edges[edge.id];
		if (!placed) return edge;
		const { waypoints, labelPosition } = placed;
		const joinsTheSame =
			JSON.stringify([withoutPlace(edge.source), withoutPlace(edge.target)]) ===
			JSON.stringify([withoutPlace(placed.source), withoutPlace(placed.target)]);
		return joinsTheSame
			? { ...edge, waypoints, labelPosition, source: placed.source, target: placed.target }
			: edge;
	});
	return {
		...page,
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	};
}

function withoutPlace(end: Page['edges'][string]['source']): string {
	return end.type === 'node' ? end.nodeId : '';
}
