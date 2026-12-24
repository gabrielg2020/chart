import type { Point } from '../model/schema.ts';
import { roundCoordinate } from './box.ts';

const same = 0.005;

/** Drops repeated points and points in the middle of a straight run. A sharp turn back is kept. */
export function simplify(points: readonly Point[]): Point[] {
	const result: Point[] = [];
	for (const point of points) {
		const last = result.at(-1);
		if (last && Math.abs(last.x - point.x) < same && Math.abs(last.y - point.y) < same) continue;
		const before = result.at(-2);
		if (last && before && isBetween(before, last, point)) result.pop();
		result.push(point);
	}
	return result;
}

function isBetween(before: Point, middle: Point, after: Point): boolean {
	const x1 = middle.x - before.x;
	const y1 = middle.y - before.y;
	const x2 = after.x - middle.x;
	const y2 = after.y - middle.y;
	const isUpright = Math.abs(x1) < same && Math.abs(x2) < same;
	const isLevel = Math.abs(y1) < same && Math.abs(y2) < same;
	return (isUpright && y1 * y2 > 0) || (isLevel && x1 * x2 > 0);
}

function isRetreat(before: Point, middle: Point, after: Point): boolean {
	const x1 = middle.x - before.x;
	const y1 = middle.y - before.y;
	const x2 = after.x - middle.x;
	const y2 = after.y - middle.y;
	const isUpright = Math.abs(x1) < same && Math.abs(x2) < same;
	const isLevel = Math.abs(y1) < same && Math.abs(y2) < same;
	return (isUpright && y1 * y2 < 0) || (isLevel && x1 * x2 < 0);
}

/** Whether a line turns round on the spot and runs back over itself. */
export function hasRetreat(points: readonly Point[]): boolean {
	return points.some((point, index) => {
		const before = points[index - 2];
		return before !== undefined && isRetreat(before, points[index - 1] as Point, point);
	});
}

/** The line without the parts where it only goes back over itself, if there is anything left. */
export function withoutRetreats(points: readonly Point[]): Point[] {
	const line = simplify(points);
	if (!hasRetreat(line)) return line;
	const kept: Point[] = [];
	for (const point of line) {
		while (kept.length > 1 && isRetreat(kept.at(-2) as Point, kept.at(-1) as Point, point)) {
			kept.pop();
		}
		const last = kept.at(-1);
		if (!last || distanceBetween(last, point) >= same) kept.push(point);
	}
	return kept.length > 1 ? simplify(kept) : line;
}

export function roundPoint(point: Point): Point {
	return { x: roundCoordinate(point.x), y: roundCoordinate(point.y) };
}

export function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
	return (
		a.length === b.length &&
		a.every((point, index) => {
			const other = b[index] as Point;
			return point.x === other.x && point.y === other.y;
		})
	);
}

export function distanceBetween(a: Point, b: Point): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Unit vector from one point towards another, or the fallback when they are the same. */
export function directionBetween(from: Point, to: Point, fallback: Point): Point {
	const length = distanceBetween(from, to);
	return length < 1e-6 ? fallback : { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

export function pointAlong(points: readonly Point[], distance: number): Point {
	let left = Math.max(0, distance);
	for (let index = 1; index < points.length; index++) {
		const from = points[index - 1] as Point;
		const to = points[index] as Point;
		const length = distanceBetween(from, to);
		if (left <= length && length > 0) {
			const share = left / length;
			return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
		}
		left -= length;
	}
	return points.at(-1) as Point;
}
