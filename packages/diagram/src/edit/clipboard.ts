import { nodeRect } from '../geometry/bounds.ts';
import { rectCentre, unionRects } from '../geometry/rect.ts';
import { newId } from '../model/create.ts';
import type { ChartEdge, ChartNode, Endpoint, Id, Page, Point } from '../model/schema.ts';
import { settleNodes } from './nesting.ts';
import {
	hasRoomFor,
	LevelLimit,
	limitMove,
	loosePoints,
	presentEdges,
	presentNodes,
	putElements,
	shiftEndpoint,
	shiftPoint,
	withContents,
} from './shared.ts';
import { levelAbove } from './stacking.ts';
import type { Clipboard } from './types.ts';

/** Copies shapes with their contents, and the lines whose two ends are copied as well. */
export function copyElements(page: Page, ids: Iterable<Id>): Clipboard {
	const given = [...ids];
	const nodeIds = withContents(page, presentNodes(page, given));
	const pickedLines = new Set(presentEdges(page, given).map((edge) => edge.id));
	const isCopied = (edge: ChartEdge, endpoint: Endpoint): boolean =>
		endpoint.type === 'node' ? nodeIds.has(endpoint.nodeId) : pickedLines.has(edge.id);
	const edges = Object.values(page.edges).filter(
		(edge) => isCopied(edge, edge.source) && isCopied(edge, edge.target),
	);
	return {
		nodes: Object.values(page.nodes).filter((node) => nodeIds.has(node.id)),
		edges,
		pickedLines: edges.flatMap(({ id }) => (pickedLines.has(id) ? [id] : [])),
	};
}

export interface Pasted {
	page: Page;
	/** Every copy. None when the page has no room for them. */
	ids: Id[];
	/** The copies to select: the outermost shapes, and the lines that were picked themselves. */
	outermost: Id[];
}

/** Adds copies with fresh ids on top of everything else, in the containers they land on. */
export function pasteElements(
	page: Page,
	clipboard: Clipboard,
	place: { offset: Point } | { centre: Point },
): Pasted {
	const nothing: Pasted = { page, ids: [], outermost: [] };
	const nodeIds = new Map(clipboard.nodes.map((node) => [node.id, newId()]));
	const isAttached = (endpoint: Endpoint): boolean =>
		endpoint.type === 'point' || nodeIds.has(endpoint.nodeId);
	const lines = clipboard.edges.filter(
		(edge) => isAttached(edge.source) && isAttached(edge.target),
	);
	if (clipboard.nodes.length + lines.length === 0) return nothing;
	if (!hasRoomFor(page, clipboard.nodes.length, lines.length)) return nothing;

	const points = [...clipboard.nodes, ...lines.flatMap(loosePoints)];
	const by = limitMove(
		points,
		'offset' in place ? place.offset : offsetTo(clipboard.nodes, lines, place.centre),
	);

	const membersByGroup = Map.groupBy(clipboard.nodes, (node) => node.groupId);
	const groupIds = new Map<Id | null, Id>();
	for (const [groupId, members] of membersByGroup) {
		if (groupId !== null && members.length > 1) groupIds.set(groupId, newId());
	}

	const firstNodeLevel = levelAbove(Object.values(page.nodes));
	const nodes = clipboard.nodes
		.toSorted((a, b) => a.z - b.z)
		.map(
			(node, index): ChartNode => ({
				...node,
				...shiftPoint(node, by),
				id: nodeIds.get(node.id) as Id,
				parentId: node.parentId === null ? null : (nodeIds.get(node.parentId) ?? null),
				groupId: groupIds.get(node.groupId) ?? null,
				z: Math.min(LevelLimit, firstNodeLevel + index),
			}),
		);
	const attach = (endpoint: Endpoint): Endpoint =>
		endpoint.type === 'node'
			? { ...endpoint, nodeId: nodeIds.get(endpoint.nodeId) as Id }
			: shiftEndpoint(endpoint, by);
	const firstLineLevel = levelAbove(Object.values(page.edges));
	const edgeIds = new Map(lines.map((edge) => [edge.id, newId()]));
	const edges = lines
		.toSorted((a, b) => a.z - b.z)
		.map(
			(edge, index): ChartEdge => ({
				...edge,
				id: edgeIds.get(edge.id) as Id,
				source: attach(edge.source),
				target: attach(edge.target),
				waypoints: edge.waypoints.map((point) => shiftPoint(point, by)),
				z: Math.min(LevelLimit, firstLineLevel + index),
			}),
		);
	return {
		page: settleNodes(putElements(page, nodes, edges), nodes),
		ids: [...nodes, ...edges].map((element) => element.id),
		outermost: [
			...nodes.filter((node) => node.parentId === null).map((node) => node.id),
			...(clipboard.pickedLines ?? []).flatMap((id) => edgeIds.get(id) ?? []),
		],
	};
}

/** The whole-number move that brings the middle of these elements to a point. */
function offsetTo(nodes: readonly ChartNode[], lines: readonly ChartEdge[], centre: Point): Point {
	const bounds = unionRects([
		...nodes.map(nodeRect),
		...lines.flatMap(loosePoints).map((point) => ({ ...point, width: 0, height: 0 })),
	]);
	if (!bounds) return { x: 0, y: 0 };
	const current = rectCentre(bounds);
	return { x: Math.round(centre.x - current.x), y: Math.round(centre.y - current.y) };
}
