import { edgeTextSize } from '../geometry/edgeText.ts';
import type { ChartEdge, Id, Point, Side } from '../model/schema.ts';
import { nodeAnchor, sideInset } from './anchors.ts';
import {
	type Box,
	boxContainsBox,
	boxContainsPoint,
	type Direction,
	DirectionX,
	DirectionY,
	isHorizontal,
	oppositeDirection,
	outwardDirection,
	roundCoordinate,
} from './box.ts';
import { Margin } from './grid.ts';
import { MarkerLength, markerScale } from './markers.ts';
import type { Solid } from './solids.ts';

/** One end of a line, with everything looked up. */
export interface LineEnd {
	/** Null for a free end. */
	solid: Solid | null;
	/** Where a free end is, or the middle of the shape. */
	centre: Point;
	side: Side | 'auto';
	offset: number | null;
	/** The shape holds the other end of the line, so the line runs into it instead of away. */
	isInward: boolean;
	/** How far the line runs straight before its first bend, when there is room. */
	stub: number;
	/** The way this part of the chart reads, when the shapes around the line make that clear. */
	flow: Flow | null;
}

export type Flow = 'across' | 'down';

export type LineEnds = [source: LineEnd, target: LineEnd];

/** A place where a line meets its end. */
export interface Port {
	side: Side | null;
	offset: number;
	point: Point;
	/** The way a line leaves from here. Null when any way will do. */
	direction: Direction | null;
	/** Where the line leaves the shape's rectangle, which its outline may be inside of. */
	base: Point;
	/** End of the straight part next to the shape. */
	stub: Point;
	/** Extra cost when there is little room to turn. */
	cramped: number;
	/** Another shape lies over the place where the line would leave this one. */
	isCovered: boolean;
	/** Where along the side the line would have met it, had there been no title in the way. */
	wanted: number | null;
	/** Extra cost of using this side at all. */
	cost: number;
}

const minimumStub = 4;
const blockedCost = 600;
/** What it costs to use each kind of side, so that facing sides win unless another is better. */
const sideCosts = { straight: 0, turning: 45, cramped: 25, beside: 70, behind: 95 } as const;
const againstFlowCost = 180;
const leaveAcrossCost = 12;
const roomyApproach = 40;
const smallestFlowGap = 24;
const loopStub = 26;
const widestLoopStub = 110;

export function resolveEnds(edge: ChartEdge, solids: ReadonlyMap<Id, Solid>): LineEnds | null {
	const source = resolveEnd(edge, 'source', solids);
	const target = resolveEnd(edge, 'target', solids);
	if (!source || !target) return null;
	source.isInward = isInside(target, source) && !isInside(source, target);
	target.isInward = isInside(source, target) && !isInside(target, source);
	if (source.solid && source.solid === target.solid) {
		const text = edgeTextSize(edge);
		const stub = Math.min(widestLoopStub, Math.max(loopStub, text.width + 12));
		source.stub = Math.max(source.stub, stub);
		target.stub = Math.max(target.stub, loopStub);
	}
	return [source, target];
}

function resolveEnd(
	edge: ChartEdge,
	which: 'source' | 'target',
	solids: ReadonlyMap<Id, Solid>,
): LineEnd | null {
	const endpoint = edge[which];
	const stub = stubLength(edge, which);
	if (endpoint.type === 'point') {
		const centre = { x: roundCoordinate(endpoint.x), y: roundCoordinate(endpoint.y) };
		return { solid: null, centre, side: 'auto', offset: null, isInward: false, stub, flow: null };
	}
	const solid = solids.get(endpoint.nodeId);
	if (!solid) return null;
	const { rect } = solid;
	return {
		solid,
		centre: { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 },
		side: endpoint.side,
		offset: endpoint.offset,
		isInward: false,
		stub,
		flow: null,
	};
}

/** How far a line runs straight out of a shape, which has to fit its marker. */
export function stubLength(edge: ChartEdge, which: 'source' | 'target'): number {
	const marker = which === 'source' ? edge.startMarker : edge.endMarker;
	const reach = MarkerLength[marker] * markerScale(edge.style.strokeWidth ?? 1.5);
	return Math.max(Margin, reach + 5);
}

function isInside(inner: LineEnd, outer: LineEnd): boolean {
	if (!outer.solid || inner.solid === outer.solid) return false;
	return inner.solid
		? boxContainsBox(outer.solid.rect, inner.solid.rect)
		: boxContainsPoint(outer.solid.rect, inner.centre);
}

export function isAcrossSide(side: Side): boolean {
	return side === 'left' || side === 'right';
}

/** The stretch of page a side covers, along the side. */
export function sideSpan(solid: Solid, side: Side): { from: number; length: number } {
	const { node } = solid;
	return isAcrossSide(side)
		? { from: node.y, length: node.height }
		: { from: node.x, length: node.width };
}

/** Where on a side a line may be moved to, to make it straighter. */
export function slideRange(
	solid: Solid,
	side: Side,
	isShared = false,
): { from: number; to: number } {
	const { from, length } = sideSpan(solid, side);
	const inset = sideInset(solid.node, side) * (isShared ? 0.6 : 1);
	return { from: from + inset, to: from + length - inset };
}

export function offsetAt(solid: Solid, side: Side, along: number): number {
	const { from, length } = sideSpan(solid, side);
	return Math.min(1, Math.max(0, (along - from) / length));
}

export function directionOf(end: LineEnd, side: Side): Direction {
	const outward = outwardDirection(side);
	return end.isInward ? oppositeDirection(outward) : outward;
}

export function portAt(end: LineEnd, side: Side, offset: number, bodies: readonly Box[]): Port {
	const solid = end.solid as Solid;
	const anchor = nodeAnchor(solid.node, side, offset);
	const point = { x: roundCoordinate(anchor.x), y: roundCoordinate(anchor.y) };
	const direction = directionOf(end, side);
	const base = end.isInward ? point : edgeOfBox(solid.rect, side, point);
	const room = roomAhead(base, direction, bodies, end.stub * 2);
	const length = Math.min(end.stub, room / 2);
	const stub = {
		x: roundCoordinate(base.x + (DirectionX[direction] as number) * length),
		y: roundCoordinate(base.y + (DirectionY[direction] as number) * length),
	};
	const isCovered = bodies.some(
		(body) => !solid.bodies.includes(body) && covers(body, point, base),
	);
	const cramped = isCovered || length < minimumStub ? blockedCost : (end.stub - length) * 2;
	return { side, offset, point, direction, base, stub, cramped, isCovered, wanted: null, cost: 0 };
}

export function freePort(end: LineEnd): Port {
	const { centre } = end;
	return {
		side: null,
		offset: 0,
		point: centre,
		direction: null,
		base: centre,
		stub: centre,
		cramped: 0,
		isCovered: false,
		wanted: null,
		cost: 0,
	};
}

function covers(body: Box, from: Point, to: Point): boolean {
	return (
		Math.min(from.x, to.x) < body.right &&
		Math.max(from.x, to.x) > body.left &&
		Math.min(from.y, to.y) < body.bottom &&
		Math.max(from.y, to.y) > body.top
	);
}

/** The outline may be further in than the rectangle, but a line can only turn outside both. */
function edgeOfBox(rect: Box, side: Side, point: Point): Point {
	switch (side) {
		case 'left':
			return { x: Math.min(point.x, rect.left), y: point.y };
		case 'right':
			return { x: Math.max(point.x, rect.right), y: point.y };
		case 'top':
			return { x: point.x, y: Math.min(point.y, rect.top) };
		case 'bottom':
			return { x: point.x, y: Math.max(point.y, rect.bottom) };
	}
}

/** Distance to the first thing in the way, up to a limit. */
function roomAhead(
	from: Point,
	direction: Direction,
	bodies: readonly Box[],
	limit: number,
): number {
	let room = limit;
	const isAcross = isHorizontal(direction);
	const at = isAcross ? from.y : from.x;
	const start = isAcross ? from.x : from.y;
	const isForward = direction < 2;
	for (const body of bodies) {
		const near = isAcross ? body.top : body.left;
		const far = isAcross ? body.bottom : body.right;
		if (at <= near - 2 || at >= far + 2) continue;
		const low = isAcross ? body.left : body.top;
		const high = isAcross ? body.right : body.bottom;
		if (isForward ? high <= start : low >= start) continue;
		room = Math.min(room, Math.max(0, isForward ? low - start : start - high));
	}
	return room;
}

/** How much a line should avoid each side, given where its other end is. Zero is best. */
export function sideCost(end: LineEnd, other: LineEnd, side: Side, isSource: boolean): number {
	if (!end.solid || end.isInward || other.isInward) return 0;
	if (end.solid === other.solid) return selfLoopCosts[isSource ? 'source' : 'target'][side];
	const own = withTextBelow(end.solid);
	const { left, top, right, bottom } = other.solid
		? withTextBelow(other.solid)
		: pointBox(other.centre);
	const gapX = Math.max(left - own.right, own.left - right);
	const gapY = Math.max(top - own.bottom, own.top - bottom);
	const deltaX = other.centre.x - end.centre.x;
	const deltaY = other.centre.y - end.centre.y;
	const isAcross = isAcrossSide(side);
	const gap = isAcross ? gapX : gapY;
	const crossGap = isAcross ? gapY : gapX;
	const delta = isAcross ? deltaX : deltaY;
	const isTowards = delta === 0 ? false : delta > 0 === (side === 'right' || side === 'bottom');
	const hasFlow = end.flow !== null && (end.flow === 'across' ? gapX : gapY) >= smallestFlowGap;
	const flow = hasFlow ? end.flow : null;
	if (gap <= 0) {
		const isDetour = flow !== null && isTowards && Math.abs(delta) > smallestFlowGap;
		return (isDetour ? againstFlowCost : sideCosts.beside) + (isTowards ? 0 : 5);
	}
	if (!isTowards) return sideCosts.behind;
	if (flow !== null) return isAcross === (flow === 'across') ? 0 : againstFlowCost;
	const isMain = crossGap <= 0 || isAcross === Math.abs(deltaX) >= Math.abs(deltaY);
	if (isMain) return isSource ? sideCosts.straight : sideCosts.straight + leaveAcrossCost;
	const cramped = Math.max(0, 1 - gap / roomyApproach) * sideCosts.cramped;
	return sideCosts.turning + cramped + (isSource ? leaveAcrossCost : 0);
}

/** A line from a shape to itself goes round the top right corner, clear of any text below. */
const selfLoopCosts: Record<'source' | 'target', Record<Side, number>> = {
	source: { right: 0, top: 60, left: 80, bottom: 200 },
	target: { top: 0, right: 60, left: 80, bottom: 200 },
};

function withTextBelow(solid: Solid): Box {
	return { ...solid.rect, bottom: solid.outer.bottom };
}

function pointBox(point: Point): Box {
	return { left: point.x, right: point.x, top: point.y, bottom: point.y };
}
