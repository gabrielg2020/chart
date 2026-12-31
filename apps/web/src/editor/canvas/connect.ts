import { getShape, isContainerShape } from '@chart/catalogue';
import {
	addEdge,
	addNode,
	anchorNear,
	type ChartNode,
	createEdge,
	createNode,
	type Endpoint,
	type Id,
	inflateRect,
	nodeAnchor,
	nodeEndpoint,
	nodeOuterRect,
	nodeRect,
	type Page,
	type Point,
	rectContainsPoint,
	type Side,
} from '@chart/diagram';
import type { ConnectTarget } from './canvasUi.ts';
import { paintOrderOf } from './sceneCache.ts';
import { ConnectionPointGap, GridSize, Reach } from './settings.ts';

export const Outward: Record<Side, Point> = {
	top: { x: 0, y: -1 },
	right: { x: 1, y: 0 },
	bottom: { x: 0, y: 1 },
	left: { x: -1, y: 0 },
};

/** Where the dot that starts a line from one side sits: just outside the shape, at any zoom. */
export function connectionPoint(node: ChartNode, side: Side, zoom: number): Point {
	const anchor = nodeAnchor(node, side, 0.5);
	const gap = ConnectionPointGap / zoom;
	return { x: anchor.x + Outward[side].x * gap, y: anchor.y + Outward[side].y * gap };
}

/** The part of a side where an end counts as in the middle, so that a line there goes straight when it can. */
const middleReach = 10;

function sideNear(node: ChartNode, point: Point, zoom: number): Side | null {
	const { side } = anchorNear(node, point);
	const rect = nodeRect(node);
	const reach = isContainerShape(node.shape)
		? Reach.side / zoom
		: Math.min(Reach.side / zoom, rect.width / 4, rect.height / 4);
	const outer = nodeOuterRect(node);
	const depth = {
		top: point.y - outer.y,
		right: outer.x + outer.width - point.x,
		bottom: outer.y + outer.height - point.y,
		left: point.x - outer.x,
	}[side];
	const anchor = nodeAnchor(node, side, anchorNear(node, point).offset);
	const distance = Math.hypot(point.x - anchor.x, point.y - anchor.y);
	return Math.min(Math.abs(depth), distance) <= reach ? side : null;
}

export interface Attachment {
	endpoint: Endpoint;
	target: ConnectTarget | null;
}

/** What a line end at this point would join: a side, anywhere on a shape, or nothing. */
export function attachmentAt(
	page: Page,
	point: Point,
	zoom: number,
	ignore?: ReadonlySet<Id>,
): Attachment {
	const loose: Attachment = {
		endpoint: { type: 'point', x: Math.round(point.x), y: Math.round(point.y) },
		target: null,
	};
	const { containers, nodes } = paintOrderOf(page);
	const reach = Reach.side / zoom;
	const node = [...nodes.toReversed(), ...containers.toReversed()].find(
		(candidate) =>
			!ignore?.has(candidate.id) &&
			rectContainsPoint(inflateRect(nodeOuterRect(candidate), reach / 2), point) &&
			(!isContainerShape(candidate.shape) || sideNear(candidate, point, zoom) !== null),
	);
	if (!node) return loose;
	const side = sideNear(node, point, zoom);
	if (side === null) {
		const rect = nodeRect(node);
		return {
			endpoint: nodeEndpoint(node.id),
			target: {
				nodeId: node.id,
				side: null,
				at: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
			},
		};
	}
	const { offset } = anchorNear(node, point);
	const length = side === 'top' || side === 'bottom' ? node.width : node.height;
	const isMiddle = Math.abs(offset - 0.5) * length <= middleReach / zoom;
	const exact = isMiddle ? null : Math.round(offset * 100) / 100;
	return {
		endpoint: nodeEndpoint(node.id, side, exact),
		target: { nodeId: node.id, side, at: nodeAnchor(node, side, exact ?? 0.5) },
	};
}

function snap(value: number): number {
	return Math.round(value / GridSize) * GridSize;
}

/** Adds a shape and joins a line to it, placed so that the line runs straight into its near side. */
export function addConnectedShape(
	page: Page,
	source: Endpoint,
	at: Point,
	shapeId: string,
	ids: { node: Id; edge: Id },
): Page {
	const shape = getShape(shapeId);
	const size = { width: shape.defaultWidth, height: shape.defaultHeight };
	const from = source.type === 'point' ? source : middleOf(page.nodes[source.nodeId] as ChartNode);
	const across = Math.abs(at.x - from.x) >= Math.abs(at.y - from.y);
	const x = across ? (at.x >= from.x ? at.x : at.x - size.width) : at.x - size.width / 2;
	const y = across ? at.y - size.height / 2 : at.y >= from.y ? at.y : at.y - size.height;
	const node = createNode({ id: ids.node, shape: shapeId, x: snap(x), y: snap(y), ...size });
	if (source.type === 'node') alignWith(node, page.nodes[source.nodeId], across);
	const edge = createEdge({ id: ids.edge, source, target: nodeEndpoint(ids.node) });
	return addEdge(addNode(page, node), edge);
}

function middleOf(node: ChartNode): Point {
	return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
}

/** Levels a new shape with the one it came from when they are nearly level anyway. */
function alignWith(node: ChartNode, other: ChartNode | undefined, across: boolean): void {
	if (!other) return;
	const nearly = 24;
	const wanted = middleOf(other);
	const current = middleOf(node);
	if (across && Math.abs(wanted.y - current.y) < nearly) node.y += wanted.y - current.y;
	if (!across && Math.abs(wanted.x - current.x) < nearly) node.x += wanted.x - current.x;
}
