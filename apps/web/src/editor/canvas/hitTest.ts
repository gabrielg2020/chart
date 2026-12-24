import { getShape, isContainerShape } from '@chart/catalogue';
import {
	type ChartNode,
	ContainerIconSize,
	closestPointOnRoute,
	type EdgeRoute,
	edgeTextLayout,
	type Id,
	inflateRect,
	laneHeader,
	nodeRect,
	nodeTextLayout,
	type Page,
	type Point,
	type Rect,
	type RouteMap,
	rectContainsPoint,
	rectContainsRect,
	rectsOverlap,
} from '@chart/diagram';
import { paintOrderOf } from './sceneCache.ts';

export type Hit =
	| { type: 'node'; id: Id }
	| { type: 'container'; id: Id; part: 'frame' | 'inside' }
	| { type: 'edge'; id: Id; part: 'line' | 'text'; segment: number };

export interface HitOptions {
	/** Chart units around a thin line that still count as touching it. */
	tolerance: number;
	/** Shapes smaller than this are taken to be this big wherever no other shape is, for a finger. */
	smallestTarget?: number;
	ignore?: ReadonlySet<Id>;
}

/** Room around small text that still counts as touching it. */
const textReach = 4;

function hitsText(covers: Rect | null, point: Point): boolean {
	return covers !== null && rectContainsPoint(inflateRect(covers, textReach), point);
}

function hitsShape(node: ChartNode, point: Point): boolean {
	if (rectContainsPoint(nodeRect(node), point)) return true;
	const { isBelow, covers } = nodeTextLayout(node);
	return isBelow && hitsText(covers, point);
}

/** The corner icon or lane header of a container. */
export function titleBand(node: ChartNode): Rect | null {
	const shape = getShape(node.shape);
	if (shape.kind !== 'container') return null;
	const rect = nodeRect(node);
	if (shape.icon) return { ...rect, width: ContainerIconSize, height: ContainerIconSize };
	return laneHeader(shape, rect);
}

/** The border and title of a container, which is all of it that can be grabbed. */
export function hitsFrame(node: ChartNode, point: Point, tolerance: number): boolean {
	const rect = nodeRect(node);
	if (!rectContainsPoint(inflateRect(rect, tolerance), point)) return false;
	const inner = inflateRect(rect, -tolerance);
	if (inner.width <= 0 || inner.height <= 0 || !rectContainsPoint(inner, point)) return true;
	const band = titleBand(node);
	return (
		(band !== null && rectContainsPoint(band, point)) ||
		hitsText(nodeTextLayout(node).covers, point)
	);
}

/** The nearest small shape whose room for a finger covers a point. */
function smallShapeAround(nodes: readonly ChartNode[], point: Point, smallest: number): Id | null {
	let nearest: { id: Id; distance: number } | null = null;
	for (const node of nodes) {
		const away = {
			x: Math.abs(point.x - node.x - node.width / 2),
			y: Math.abs(point.y - node.y - node.height / 2),
		};
		if (away.x > Math.max(node.width, smallest) / 2) continue;
		if (away.y > Math.max(node.height, smallest) / 2) continue;
		const distance = Math.hypot(away.x, away.y);
		if (!nearest || distance < nearest.distance) nearest = { id: node.id, distance };
	}
	return nearest?.id ?? null;
}

/** The topmost thing at a point, front to back: line text, shapes, lines, containers. */
export function hitTest(
	page: Page,
	routes: RouteMap,
	point: Point,
	{ tolerance, smallestTarget = 0, ignore }: HitOptions,
): Hit | null {
	const { containers, edges, nodes } = paintOrderOf(page);
	for (const edge of edges.toReversed()) {
		const route = routes.get(edge.id);
		if (!route || edge.text === '' || ignore?.has(edge.id)) continue;
		if (hitsText(edgeTextLayout(edge, route).covers, point)) {
			return { type: 'edge', id: edge.id, part: 'text', segment: 0 };
		}
	}
	for (const node of nodes.toReversed()) {
		if (!ignore?.has(node.id) && hitsShape(node, point)) return { type: 'node', id: node.id };
	}
	if (smallestTarget > 0) {
		const others = nodes.filter((node) => !ignore?.has(node.id));
		const id = smallShapeAround(others, point, smallestTarget);
		if (id !== null) return { type: 'node', id };
	}
	let nearest: { hit: Hit; distance: number } | null = null;
	for (const edge of edges.toReversed()) {
		const route = routes.get(edge.id);
		if (!route || ignore?.has(edge.id)) continue;
		const reach = tolerance + (edge.style.strokeWidth ?? 1) / 2;
		const { distance, segment } = closestPointOnRoute(route, point);
		if (distance > reach || (nearest && nearest.distance <= distance)) continue;
		nearest = { hit: { type: 'edge', id: edge.id, part: 'line', segment }, distance };
	}
	if (nearest) return nearest.hit;
	let inside: Hit | null = null;
	for (const container of containers.toReversed()) {
		if (ignore?.has(container.id)) continue;
		if (hitsFrame(container, point, tolerance)) {
			return { type: 'container', id: container.id, part: 'frame' };
		}
		if (!inside && rectContainsPoint(nodeRect(container), point)) {
			inside = { type: 'container', id: container.id, part: 'inside' };
		}
	}
	return inside;
}

function segmentCrossesRect(from: Point, to: Point, rect: Rect): boolean {
	let start = 0;
	let end = 1;
	const clips: [step: number, distance: number][] = [
		[from.x - to.x, from.x - rect.x],
		[to.x - from.x, rect.x + rect.width - from.x],
		[from.y - to.y, from.y - rect.y],
		[to.y - from.y, rect.y + rect.height - from.y],
	];
	for (const [step, distance] of clips) {
		if (step === 0) {
			if (distance < 0) return false;
			continue;
		}
		const at = distance / step;
		if (step < 0) start = Math.max(start, at);
		else end = Math.min(end, at);
	}
	return start <= end;
}

export function routeCrossesRect(route: EdgeRoute, rect: Rect): boolean {
	return route.points.some((point, index) => {
		const next = route.points[index + 1];
		return next !== undefined && segmentCrossesRect(point, next, rect);
	});
}

/** What a marquee picks up: anything it touches, but a container only once it is all inside. */
export function elementsInRect(page: Page, routes: RouteMap, rect: Rect): Id[] {
	const found: Id[] = [];
	for (const node of Object.values(page.nodes)) {
		if (node.locked) continue;
		const bounds = nodeRect(node);
		const picked = isContainerShape(node.shape)
			? rectContainsRect(rect, bounds)
			: rectsOverlap(rect, bounds);
		if (picked) found.push(node.id);
	}
	for (const edge of Object.values(page.edges)) {
		const route = routes.get(edge.id);
		if (route && !edge.locked && routeCrossesRect(route, rect)) found.push(edge.id);
	}
	return found;
}
