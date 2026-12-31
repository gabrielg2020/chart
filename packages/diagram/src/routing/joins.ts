import type { Point } from '../model/schema.ts';
import { type Box, boxesOverlap } from './box.ts';
import type { LineEnds } from './ends.ts';
import { samePoints, simplify } from './polyline.ts';

/** A line that may share part of its way with others. */
export interface JoinableLine {
	ends: LineEnds;
	points: Point[];
	bodies: readonly Box[];
	titles: readonly Box[];
	isPinned: boolean;
	/** Names of the places it shares with other lines, for its source and its target. */
	joins: [string | null, string | null];
}

/** Space kept beside a run that moves to turn off with the others. */
const besideRun = 6;

/**
 * Finds the lines whose ends were put in the very same place on a shape, and lets them turn off
 * together, so that they look like one line that splits up or comes together.
 */
export function joinLines(lines: readonly JoinableLine[]): void {
	const groups = new Map<string, { line: JoinableLine; which: 0 | 1 }[]>();
	for (const line of lines) {
		if (line.isPinned) continue;
		for (const which of [0, 1] as const) {
			const { solid, offset } = line.ends[which];
			const point = line.points.at(-which);
			if (!solid || offset === null || !point) continue;
			const key = `${solid.id} ${line.ends[which].side} ${point.x} ${point.y}`;
			const group = groups.get(key);
			if (group) group.push({ line, which });
			else groups.set(key, [{ line, which }]);
		}
	}
	for (const [key, group] of groups) {
		if (group.length < 2) continue;
		for (const { line, which } of group) {
			line.points = simplify(line.points);
			line.joins[which] = key;
		}
		turnTogether(group);
	}
}

/** The points of a line, starting from the end it shares. */
export function pointsFrom(points: readonly Point[], which: 0 | 1): Point[] {
	return which === 0 ? [...points] : points.toReversed();
}

/** Lines that go on in the same direction after a step aside can take that step anywhere between. */
function canTurnSooner([start, corner, next, after]: readonly Point[]): boolean {
	if (!start || !corner || !next || !after) return false;
	return (
		(corner.x - start.x) * (after.x - next.x) + (corner.y - start.y) * (after.y - next.y) > 0 &&
		(corner.x === start.x) === (after.x === next.x)
	);
}

function turnTogether(group: readonly { line: JoinableLine; which: 0 | 1 }[]): void {
	const turning = group
		.map((member) => ({ ...member, points: pointsFrom(member.line.points, member.which) }))
		.filter(({ points }) => canTurnSooner(points));
	const depth = ({ points: [start, corner] }: { points: Point[] }): number =>
		Math.abs((corner as Point).x - (start as Point).x) +
		Math.abs((corner as Point).y - (start as Point).y);
	const first = turning.toSorted((a, b) => depth(a) - depth(b))[0];
	if (!first) return;
	const level = first.points[1] as Point;
	for (const { line, which, points } of turning) {
		const moved = turnAt(points, level);
		if (samePoints(moved, points)) continue;
		const [, corner, next] = moved as [Point, Point, Point];
		const strips = [boxAlong(corner, next), boxAlong(next, points[2] as Point)];
		const isBlocked = [...line.bodies, ...line.titles].some((box) =>
			strips.some((strip) => boxesOverlap(box, strip)),
		);
		if (!isBlocked) line.points = pointsFrom(moved, which);
	}
}

function turnAt(points: readonly Point[], level: Point): Point[] {
	const [start, corner, next] = points as [Point, Point, Point];
	const isUpright = start.x === corner.x;
	const place = (point: Point): Point =>
		isUpright ? { x: point.x, y: level.y } : { x: level.x, y: point.y };
	return points.with(1, place(corner)).with(2, place(next));
}

function boxAlong(from: Point, to: Point): Box {
	return {
		left: Math.min(from.x, to.x) - besideRun,
		right: Math.max(from.x, to.x) + besideRun,
		top: Math.min(from.y, to.y) - besideRun,
		bottom: Math.max(from.y, to.y) + besideRun,
	};
}
