import type { ChartEdge, Endpoint, Id, Page } from '../model/schema.ts';
import { isAcrossSide } from '../routing/ends.ts';
import type { RouteMap } from '../routing/types.ts';
import { patchEdges } from './change.ts';

type NodeEndpoint = Extract<Endpoint, { type: 'node' }>;

/** How near two ends have to be to count as one place, and the share of a side that never exceeds. */
const joinReach = 14;
const mostOfSide = 1 / 6;

export interface Join {
	/** Where the end goes: the place it shares, or where it was going when there is nothing there. */
	endpoint: Endpoint;
	/** Puts the lines that already end there in exactly the same place. */
	apply: (page: Page) => Page;
}

function linksSameShapes(edge: ChartEdge, own: Id, other: Endpoint | null): boolean {
	const far = edge.source.type === 'node' && edge.source.nodeId === own ? edge.target : edge.source;
	return far.type === 'node' && other?.type === 'node' && far.nodeId === other.nodeId;
}

/**
 * Joins an end to the lines that already meet a shape in the same place, so that they are drawn as
 * one line there. `routes` are those of the page without the line itself. Lines that link the same
 * two shapes stay apart, because one would hide the other.
 */
export function joinAt(
	page: Page,
	routes: RouteMap,
	endpoint: Endpoint,
	other: Endpoint | null,
): Join {
	const alone: Join = { endpoint, apply: (current) => current };
	if (endpoint.type !== 'node' || endpoint.side === 'auto') return alone;
	const node = page.nodes[endpoint.nodeId];
	if (!node) return alone;
	const { side } = endpoint;
	const length = isAcrossSide(side) ? node.height : node.width;
	const reach = Math.min(joinReach, length * mostOfSide) / length;
	const wanted = endpoint.offset ?? 0.5;
	const near: { id: Id; end: 'source' | 'target'; own: NodeEndpoint; offset: number }[] = [];
	for (const [id, route] of routes) {
		const edge = page.edges[id];
		if (!edge || linksSameShapes(edge, node.id, other)) continue;
		for (const end of ['source', 'target'] as const) {
			const own = edge[end];
			const place = route.points.at(end === 'source' ? 0 : -1);
			const itsSide = end === 'source' ? route.sourceSide : route.targetSide;
			if (own.type !== 'node' || own.nodeId !== node.id || itsSide !== side || !place) continue;
			const along = isAcrossSide(side) ? place.y - node.y : place.x - node.x;
			const offset = own.offset ?? along / length;
			// A locked line cannot be put in the shared place, only be there already.
			if (edge.locked && own.offset === null) continue;
			if (Math.abs(offset - wanted) <= reach) near.push({ id, end, own, offset });
		}
	}
	const nearest = near.toSorted(
		(a, b) => Math.abs(a.offset - wanted) - Math.abs(b.offset - wanted),
	);
	const first = nearest[0];
	if (!first) return alone;
	const isMiddle = first.own.offset === null && Math.abs(first.offset - 0.5) <= reach;
	const offset = isMiddle ? 0.5 : Math.round(first.offset * 1000) / 1000;
	const shared = { ...endpoint, offset };
	return {
		endpoint: shared,
		apply: (current) =>
			near.reduce((joined, { id, end }) => patchEdges(joined, [id], { [end]: shared }), current),
	};
}
