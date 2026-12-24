import type { Rect } from '../geometry/rect.ts';
import { descendantIds } from '../model/hierarchy.ts';
import { isSame } from '../model/patch.ts';
import {
	type ChartEdge,
	type ChartNode,
	type Endpoint,
	type Id,
	Limits,
	type Page,
	type Point,
} from '../model/schema.ts';

/** The furthest a coordinate and a level may go, as the document schema has it. */
export const CoordinateLimit = 1_000_000;
export const LevelLimit = 1e9;
export const SmallestNode = 8;
export const LargestNode = 100_000;

export function findNode(page: Page, id: Id): ChartNode | undefined {
	return Object.hasOwn(page.nodes, id) ? page.nodes[id] : undefined;
}

export function findEdge(page: Page, id: Id): ChartEdge | undefined {
	return Object.hasOwn(page.edges, id) ? page.edges[id] : undefined;
}

export function presentNodes(page: Page, ids: Iterable<Id>): ChartNode[] {
	return [...new Set(ids)].flatMap((id) => findNode(page, id) ?? []);
}

export function presentEdges(page: Page, ids: Iterable<Id>): ChartEdge[] {
	return [...new Set(ids)].flatMap((id) => findEdge(page, id) ?? []);
}

export function editableNodes(page: Page, ids: Iterable<Id>): ChartNode[] {
	return presentNodes(page, ids).filter((node) => !node.locked);
}

export function editableEdges(page: Page, ids: Iterable<Id>): ChartEdge[] {
	return presentEdges(page, ids).filter((edge) => !edge.locked);
}

/**
 * The page with these elements put in place of the ones with the same ids. Elements that turn out
 * equal to what is there are left alone, so an edit without effect returns the page it was given.
 */
export function putElements(
	page: Page,
	nodes: Iterable<ChartNode>,
	edges: Iterable<ChartEdge> = [],
): Page {
	const changedNodes = [...nodes].filter((node) => !isSame(findNode(page, node.id), node));
	const changedEdges = [...edges].filter((edge) => !isSame(findEdge(page, edge.id), edge));
	if (changedNodes.length === 0 && changedEdges.length === 0) return page;
	const next = { ...page };
	if (changedNodes.length > 0) {
		next.nodes = {
			...page.nodes,
			...Object.fromEntries(changedNodes.map((node) => [node.id, node])),
		};
	}
	if (changedEdges.length > 0) {
		next.edges = {
			...page.edges,
			...Object.fromEntries(changedEdges.map((edge) => [edge.id, edge])),
		};
	}
	return next;
}

export function hasRoomFor(page: Page, nodes: number, edges: number): boolean {
	return (
		Object.keys(page.nodes).length + nodes <= Limits.nodesPerPage &&
		Object.keys(page.edges).length + edges <= Limits.edgesPerPage
	);
}

/** Drops the noise floating point leaves behind, so equal positions stay equal. */
export function tidyNumber(value: number): number {
	return Math.round(value * 100) / 100 || 0;
}

export function clamp(value: number, least: number, most: number): number {
	return Math.max(least, Math.min(most, value));
}

export function areaOf(rect: Rect): number {
	return rect.width * rect.height;
}

function shiftCoordinate(value: number, by: number): number {
	return by === 0 ? value : clamp(tidyNumber(value + by), -CoordinateLimit, CoordinateLimit);
}

export function shiftPoint(point: Point, by: Point): Point {
	return { x: shiftCoordinate(point.x, by.x), y: shiftCoordinate(point.y, by.y) };
}

export function shiftEndpoint(endpoint: Endpoint, by: Point): Endpoint {
	return endpoint.type === 'point' ? { type: 'point', ...shiftPoint(endpoint, by) } : endpoint;
}

/** The free ends and hand-set bends of a line. */
export function loosePoints(edge: ChartEdge): Point[] {
	const ends = [edge.source, edge.target].filter((end) => end.type === 'point');
	return [...ends, ...edge.waypoints].map(({ x, y }) => ({ x, y }));
}

export function hasFreeEnd(edge: ChartEdge): boolean {
	return edge.source.type === 'point' || edge.target.type === 'point';
}

/** Shortens a move so that nothing in it leaves the page, which keeps its shape. */
export function limitMove(points: Iterable<Point>, delta: Point): Point {
	let { x, y } = delta;
	for (const point of points) {
		x = clamp(x, -CoordinateLimit - point.x, CoordinateLimit - point.x);
		y = clamp(y, -CoordinateLimit - point.y, CoordinateLimit - point.y);
	}
	return { x, y };
}

/** Moves each node by its own amount, and the bends of a line whose ends both moved alike. */
export function shiftElements(
	page: Page,
	nodeShifts: ReadonlyMap<Id, Point>,
	lineShifts: ReadonlyMap<Id, Point> = new Map(),
): Page {
	const nodes: ChartNode[] = [];
	for (const [id, by] of nodeShifts) {
		const node = findNode(page, id);
		if (!node) continue;
		nodes.push({ ...node, ...shiftPoint(node, by) });
	}

	const edges: ChartEdge[] = [];
	for (const edge of Object.values(page.edges)) {
		const own = lineShifts.get(edge.id);
		const [start, end] = [edge.source, edge.target].map((endpoint) =>
			endpoint.type === 'node' ? nodeShifts.get(endpoint.nodeId) : own,
		);
		const together = start && end && start.x === end.x && start.y === end.y ? start : undefined;
		const free = own && hasFreeEnd(edge) ? own : undefined;
		const bends = free ?? together;
		if (!bends || (bends.x === 0 && bends.y === 0)) continue;
		if (!free && edge.waypoints.length === 0) continue;
		edges.push({
			...edge,
			source: free ? shiftEndpoint(edge.source, free) : edge.source,
			target: free ? shiftEndpoint(edge.target, free) : edge.target,
			waypoints: edge.waypoints.map((point) => shiftPoint(point, bends)),
		});
	}
	return putElements(page, nodes, edges);
}

/** The given nodes and everything inside them. */
export function withContents(page: Page, nodes: readonly ChartNode[]): Set<Id> {
	const ids = nodes.map((node) => node.id);
	return new Set([...ids, ...descendantIds(page, ids)]);
}
