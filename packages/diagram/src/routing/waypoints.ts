import type { ChartEdge, Endpoint, Point, Side } from '../model/schema.ts';
import {
	type Box,
	type Direction,
	DirectionX,
	DirectionY,
	inflateBox,
	oppositeDirection,
	roundCoordinate,
} from './box.ts';
import { type LineEnd, type LineEnds, type Port, stubLength } from './ends.ts';
import { BendCost, Margin } from './grid.ts';
import { headingBetween } from './handedness.ts';
import { distanceBetween, roundPoint, simplify } from './polyline.ts';
import type { EdgeRoute } from './types.ts';

const turnBackCost = BendCost * 4;
const ownShapeCost = 500;
const otherShapeCost = 45;
const inLine = 4;

interface Step {
	point: Point;
	heading: Direction | null;
	cost: number;
	/** Points passed since the previous step, this one included. */
	passed: Point[];
	previous: Step | null;
	port: Port | null;
}

export interface GuidedLine {
	points: Point[];
	source: Port;
	target: Port;
}

/** A right-angled line through every hand-set bend, in order. */
export function routeThrough(
	waypoints: readonly Point[],
	ends: LineEnds,
	sources: readonly Port[],
	targets: readonly Port[],
	bodies: readonly Box[],
): GuidedLine {
	const own = ends.flatMap(({ solid, isInward }) => (solid && !isInward ? solid.bodies : []));
	const detours = own.map((body) => inflateBox(body, Margin));
	const costOf = (points: readonly Point[]): number => {
		let trespass = 0;
		for (const body of own) if (crosses(points, body)) trespass += ownShapeCost;
		let others = 0;
		for (const body of bodies) {
			if (!own.includes(body) && crosses(points, body)) others = otherShapeCost;
		}
		return trespass + others;
	};
	let steps: Step[] = sources.map((port) => ({
		point: port.stub,
		heading: port.direction,
		cost: port.cost + port.cramped,
		passed: [port.point, port.stub],
		previous: null,
		port,
	}));
	for (const waypoint of waypoints) {
		const best = new Map<Direction | null, Step>();
		for (const step of steps) {
			for (const next of stepsTo(step, roundPoint(waypoint), detours, costOf)) {
				const known = best.get(next.heading);
				if (!known || next.cost < known.cost - 1e-6) best.set(next.heading, next);
			}
		}
		steps = [...best.values()];
	}
	let finish: { step: Step; port: Port; cost: number } | null = null;
	for (const port of targets) {
		const arriving = port.direction === null ? null : oppositeDirection(port.direction);
		for (const step of steps) {
			for (const next of stepsTo(step, port.stub, detours, costOf)) {
				const cost = next.cost + port.cost + port.cramped + turnCost(next.heading, arriving, true);
				if (!finish || cost < finish.cost - 1e-6) finish = { step: next, port, cost };
			}
		}
	}
	const { step, port } = finish as { step: Step; port: Port };
	const points: Point[] = [port.point];
	let source = step;
	for (let current: Step | null = step; current; current = current.previous) {
		points.unshift(...current.passed);
		source = current;
	}
	return { points: simplify(points), source: source.port as Port, target: port };
}

function turnCost(from: Direction | null, to: Direction | null, isAtShape: boolean): number {
	if (from === null || to === null || from === to) return 0;
	if ((from ^ 2) === to) return isAtShape ? turnBackCost * 3 : turnBackCost;
	return BendCost;
}

/** Every sensible right-angled way to the next place, with no more than two bends on the way. */
function stepsTo(
	step: Step,
	to: Point,
	detours: readonly Box[],
	costOf: (points: readonly Point[]) => number,
): Step[] {
	const from = step.point;
	if (from.x === to.x && from.y === to.y) return [{ ...step, passed: [to], previous: step }];
	const ways: Point[][] = [];
	if (from.x === to.x || from.y === to.y) ways.push([to]);
	else ways.push([{ x: to.x, y: from.y }, to], [{ x: from.x, y: to.y }, to]);
	const xs = new Set([(from.x + to.x) / 2]);
	const ys = new Set([(from.y + to.y) / 2]);
	for (const box of detours) {
		xs.add(box.left).add(box.right);
		ys.add(box.top).add(box.bottom);
	}
	for (const x of xs) if (from.y !== to.y) ways.push([{ x, y: from.y }, { x, y: to.y }, to]);
	for (const y of ys) if (from.x !== to.x) ways.push([{ x: from.x, y }, { x: to.x, y }, to]);
	return ways.map((way) => {
		const passed = way.map(roundPoint);
		let cost = step.cost;
		let heading = step.heading;
		let previous = from;
		for (const point of passed) {
			const length = distanceBetween(previous, point);
			if (length === 0) continue;
			const next = headingBetween(previous, point);
			cost += length + turnCost(heading, next, step.port !== null && previous === from);
			heading = next;
			previous = point;
		}
		cost += costOf([from, ...passed]);
		return { point: to, heading, cost, passed, previous: step, port: null };
	});
}

function crosses(points: readonly Point[], box: Box): boolean {
	for (let index = 1; index < points.length; index++) {
		const a = points[index - 1] as Point;
		const b = points[index] as Point;
		if (
			Math.min(a.x, b.x) < box.right - 1 &&
			Math.max(a.x, b.x) > box.left + 1 &&
			Math.min(a.y, b.y) < box.bottom - 1 &&
			Math.max(a.y, b.y) > box.top + 1
		) {
			return true;
		}
	}
	return false;
}

/** What an end looks at first: the nearest bend, or the other end when there are none. */
export function guideEnd(end: LineEnd, waypoint: Point): LineEnd {
	return {
		solid: null,
		centre: waypoint,
		side: 'auto',
		offset: null,
		isInward: false,
		stub: end.stub,
		flow: null,
	};
}

/**
 * Drags one straight run of a right-angled line sideways. The other runs stay where they are, and
 * the line keeps its new course from then on, so it also stays on the sides it is on now. A run
 * beside a shape stops where the line needs its room to leave. Returns the same edge when nothing
 * moves.
 */
export function moveSegment(
	edge: ChartEdge,
	route: EdgeRoute,
	segment: number,
	delta: Point,
): ChartEdge {
	const { points } = route;
	const start = points[segment];
	const end = points[segment + 1];
	if (edge.routing !== 'orthogonal' || !start || !end) return edge;
	const isUpright = Math.abs(start.x - end.x) < Math.abs(start.y - end.y);
	const before = isUpright ? start.x : start.y;
	const isFirst = segment === 0;
	const isLast = segment === points.length - 2;
	const wanted = before + (isUpright ? delta.x : delta.y);
	const settled = settleInLine(points, segment, isUpright, wanted);
	const placed = roundCoordinate(keepClear(edge, route, segment, isUpright, settled));
	if (Math.abs(placed - before) < 0.01) return edge;
	const shift = (point: Point): Point =>
		isUpright ? { x: placed, y: point.y } : { x: point.x, y: placed };
	const jogs = jogsFor(edge, start, end, isFirst, isLast);
	const course = [
		...points.slice(0, segment),
		...(isFirst ? [start, jogs.start, shift(jogs.start)] : [shift(start)]),
		...(isLast ? [shift(jogs.end), jogs.end, end] : [shift(end)]),
		...points.slice(segment + 2),
	];
	return {
		...edge,
		source: withSide(edge.source, route.sourceSide),
		target: withSide(edge.target, route.targetSide),
		waypoints: pinsFor(simplify(course)),
	};
}

function withSide(endpoint: Endpoint, side: Side | null): Endpoint {
	if (endpoint.type !== 'node' || side === null || endpoint.side === side) return endpoint;
	return { ...endpoint, side };
}

/** Leaves the short runs at both shapes room for their markers, or as much as they have now. */
function keepClear(
	edge: ChartEdge,
	route: EdgeRoute,
	segment: number,
	isUpright: boolean,
	at: number,
): number {
	const { points } = route;
	const level = (point: Point): number => (isUpright ? point.x : point.y);
	const current = level(points[segment] as Point);
	let placed = at;
	const stayBeyond = (anchor: Point, which: 'source' | 'target'): void => {
		const run = current - level(anchor);
		const room = Math.min(stubLength(edge, which), Math.abs(run));
		const limit = level(anchor) + Math.sign(run) * room;
		placed = run > 0 ? Math.max(placed, limit) : Math.min(placed, limit);
	};
	if (segment === 1 && route.sourceSide) stayBeyond(points[0] as Point, 'source');
	if (segment === points.length - 3 && route.targetSide) {
		stayBeyond(points.at(-1) as Point, 'target');
	}
	return placed;
}

/** Lines the run up with the one before or after next, when it is dragged close to it. */
function settleInLine(
	points: readonly Point[],
	segment: number,
	isUpright: boolean,
	at: number,
): number {
	for (const neighbour of [points[segment - 1], points[segment + 2]]) {
		if (!neighbour) continue;
		const level = isUpright ? neighbour.x : neighbour.y;
		if (Math.abs(level - at) <= inLine) return level;
	}
	return at;
}

/** Where a run that ends at a shape steps aside, just clear of the shape. */
function jogsFor(
	edge: ChartEdge,
	start: Point,
	end: Point,
	isFirst: boolean,
	isLast: boolean,
): { start: Point; end: Point } {
	const heading = headingBetween(start, end);
	const length = distanceBetween(start, end);
	const limit = length / (isFirst && isLast ? 3 : 2);
	const out = Math.min(stubLength(edge, 'source') + 4, limit);
	const back = Math.min(stubLength(edge, 'target') + 4, limit);
	const x = DirectionX[heading] as number;
	const y = DirectionY[heading] as number;
	return {
		start: { x: start.x + x * out, y: start.y + y * out },
		end: { x: end.x - x * back, y: end.y - y * back },
	};
}

/**
 * One bend in the middle of each run that is not attached to an end. That is enough to hold the
 * line's course, and lets the first and last runs follow their shapes when those move.
 */
function pinsFor(course: readonly Point[]): Point[] {
	const pins: Point[] = [];
	for (let index = 1; index + 2 < course.length; index++) {
		const from = course[index] as Point;
		const to = course[index + 1] as Point;
		pins.push(roundPoint({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }));
	}
	return pins;
}
