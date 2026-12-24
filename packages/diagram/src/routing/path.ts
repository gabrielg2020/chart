import type { Point } from '../model/schema.ts';
import { cubicAt } from './flatten.ts';
import { directionBetween, distanceBetween, pointAlong } from './polyline.ts';
import type { EdgeRoute } from './types.ts';

const cornerRadius = 6;
const curveSamples = 24;

/** Room to leave at each end for a marker. */
export interface EndGaps {
	start: number;
	end: number;
}

function format(value: number): string {
	return String(Math.round(value * 100) / 100);
}

function at(point: Point): string {
	return `${format(point.x)} ${format(point.y)}`;
}

function towards(from: Point, to: Point, distance: number): Point {
	const direction = directionBetween(from, to, { x: 0, y: 0 });
	return { x: from.x + direction.x * distance, y: from.y + direction.y * distance };
}

/** Moves the two ends of a line in, without ever using up its first or last run. */
function trimEnds(points: readonly Point[], gaps: EndGaps): Point[] {
	const trimmed = [...points];
	const last = points.length - 1;
	const share = last === 1 ? 0.45 : 0.9;
	const [first, second] = points as [Point, Point];
	trimmed[0] = towards(first, second, Math.min(gaps.start, distanceBetween(first, second) * share));
	const end = points[last] as Point;
	const before = points[last - 1] as Point;
	trimmed[last] = towards(end, before, Math.min(gaps.end, distanceBetween(end, before) * share));
	return trimmed;
}

/** Straight runs with rounded corners. Corners get tighter where a run is short. */
export function roundedPath(points: readonly Point[], gaps: EndGaps): string {
	const line = trimEnds(points, gaps);
	let path = `M${at(line[0] as Point)}`;
	for (let index = 1; index + 1 < line.length; index++) {
		const before = line[index - 1] as Point;
		const corner = line[index] as Point;
		const after = line[index + 1] as Point;
		const lengthIn = distanceBetween(before, corner) / (index === 1 ? 1 : 2);
		const lengthOut = distanceBetween(corner, after) / (index + 2 === line.length ? 1 : 2);
		const radius = Math.min(cornerRadius, lengthIn, lengthOut);
		const turnsBack =
			(corner.x - before.x) * (after.x - corner.x) + (corner.y - before.y) * (after.y - corner.y) <
			-0.001;
		if (radius < 0.5 || turnsBack) {
			path += `L${at(corner)}`;
			continue;
		}
		path += `L${at(towards(corner, before, radius))}Q${at(corner)} ${at(towards(corner, after, radius))}`;
	}
	return `${path}L${at(line.at(-1) as Point)}`;
}

export function straightPath(points: readonly Point[], gaps: EndGaps): string {
	return `M${trimEnds(points, gaps).map(at).join('L')}`;
}

export interface Curve {
	path: string;
	startDirection: Point;
	endDirection: Point;
}

/**
 * A smooth curve through the points, with one cubic for each step between them. `leaving` and
 * `arriving` are the ways the line leaves its two shapes, or null at a free end. `leastReach` makes
 * room for the text of a loop.
 */
export function curveThrough(
	points: readonly Point[],
	leaving: Point | null,
	arriving: Point | null,
	gaps: EndGaps,
	leastReach = 0,
): Curve {
	const start = points[0] as Point;
	const end = points.at(-1) as Point;
	const last = points.length - 1;
	const controls: [Point, Point][] = [];
	for (let index = 0; index < last; index++) {
		const from = points[index] as Point;
		const to = points[index + 1] as Point;
		const length = distanceBetween(from, to);
		const tangentAt = (position: number): Point | null => {
			if (position === 0) return leaving;
			if (position === last) return arriving && { x: -arriving.x, y: -arriving.y };
			return directionBetween(points[position - 1] as Point, points[position + 1] as Point, {
				x: 1,
				y: 0,
			});
		};
		const out = tangentAt(index);
		const into = tangentAt(index + 1);
		const outReach =
			index === 0 && out ? Math.max(leastReach, endReach(from, to, out)) : length / 3;
		const inReach =
			index === last - 1 && into
				? Math.max(leastReach, endReach(to, from, { x: -into.x, y: -into.y }))
				: length / 3;
		const second = into ? { x: to.x - into.x * inReach, y: to.y - into.y * inReach } : null;
		const first = out ? { x: from.x + out.x * outReach, y: from.y + out.y * outReach } : null;
		controls.push([
			first ?? between(from, second ?? to, second ? 0.4 : 1 / 3),
			second ?? between(to, first ?? from, first ? 0.4 : 1 / 3),
		]);
	}
	const [firstControl] = controls[0] as [Point, Point];
	const [, lastControl] = controls[last - 1] as [Point, Point];
	const startDirection = directionBetween(firstControl, start, { x: -1, y: 0 });
	const endDirection = directionBetween(lastControl, end, { x: 1, y: 0 });
	const room = distanceBetween(start, end) * 0.45;
	const from = moved(start, startDirection, -Math.min(gaps.start, room));
	let path = `M${at(from)}`;
	for (let index = 0; index < last; index++) {
		const [first, second] = controls[index] as [Point, Point];
		const to =
			index === last - 1
				? moved(end, endDirection, -Math.min(gaps.end, room))
				: (points[index + 1] as Point);
		path += `C${at(first)} ${at(second)} ${at(to)}`;
	}
	return { path, startDirection, endDirection };
}

/** How far a curve holds its direction when it leaves a shape. */
function endReach(from: Point, to: Point, direction: Point): number {
	const ahead = (to.x - from.x) * direction.x + (to.y - from.y) * direction.y;
	const distance = distanceBetween(from, to);
	if (ahead > 0) return Math.max(ahead * 0.5, Math.min(48, distance * 0.4));
	return Math.min(180, 48 + distance * 0.35);
}

function between(from: Point, to: Point, share: number): Point {
	return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}

function moved(point: Point, direction: Point, distance: number): Point {
	return { x: point.x + direction.x * distance, y: point.y + direction.y * distance };
}

/** The line as it is drawn, as short straight steps, with the step of the route each came from. */
interface Trace {
	points: Point[];
	segments: number[];
}

const traces = new WeakMap<EdgeRoute, Trace>();

function traceOf(route: EdgeRoute): Trace {
	let trace = traces.get(route);
	if (!trace) {
		trace = route.path.includes('C') ? traceCurve(route) : traceStraight(route);
		traces.set(route, trace);
	}
	return trace;
}

function traceStraight({ points }: EdgeRoute): Trace {
	return { points, segments: points.slice(1).map((_, index) => index) };
}

function traceCurve({ points, path }: EdgeRoute): Trace {
	return traceCubics(path, points[0] as Point, points.at(-1) as Point);
}

export function traceCubics(path: string, start: Point, end: Point): Trace {
	const numbers = (path.match(/-?\d*\.?\d+/g) ?? []).map(Number);
	const trace: Trace = { points: [start], segments: [] };
	const count = Math.floor((numbers.length - 2) / 6);
	for (let index = 0; index < count; index++) {
		const base = index * 6;
		const [x0, y0, x1, y1, x2, y2, x3, y3] = numbers.slice(base, base + 8) as [
			number,
			number,
			number,
			number,
			number,
			number,
			number,
			number,
		];
		for (let step = 1; step <= curveSamples; step++) {
			const t = step / curveSamples;
			trace.points.push({ x: cubicAt(x0, x1, x2, x3, t), y: cubicAt(y0, y1, y2, y3, t) });
			trace.segments.push(index);
		}
	}
	trace.points[trace.points.length - 1] = end;
	return trace;
}

/** The nearest place on a line, with how far along it that is, from 0 to 1. */
export function closestPointOnRoute(
	route: EdgeRoute,
	point: Point,
): { point: Point; distance: number; position: number; segment: number } {
	const { points, segments } = traceOf(route);
	let best = {
		point: points[0] as Point,
		distance: Number.POSITIVE_INFINITY,
		along: 0,
		segment: 0,
	};
	let travelled = 0;
	for (let index = 1; index < points.length; index++) {
		const from = points[index - 1] as Point;
		const to = points[index] as Point;
		const deltaX = to.x - from.x;
		const deltaY = to.y - from.y;
		const squared = deltaX * deltaX + deltaY * deltaY;
		const share =
			squared === 0
				? 0
				: Math.min(
						1,
						Math.max(0, ((point.x - from.x) * deltaX + (point.y - from.y) * deltaY) / squared),
					);
		const nearest = { x: from.x + deltaX * share, y: from.y + deltaY * share };
		const distance = distanceBetween(nearest, point);
		const length = Math.sqrt(squared);
		if (distance < best.distance - 1e-9) {
			best = {
				point: nearest,
				distance,
				along: travelled + length * share,
				segment: segments[index - 1] ?? 0,
			};
		}
		travelled += length;
	}
	return {
		point: best.point,
		distance: best.distance,
		position: travelled === 0 ? 0 : best.along / travelled,
		segment: best.segment,
	};
}

export function pointAtShare(points: readonly Point[], share: number): Point {
	let length = 0;
	for (let index = 1; index < points.length; index++) {
		length += distanceBetween(points[index - 1] as Point, points[index] as Point);
	}
	return pointAlong(points, length * share);
}
