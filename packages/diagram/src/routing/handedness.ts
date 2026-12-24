import type { Point } from '../model/schema.ts';
import type { Direction } from './box.ts';

/** One straight part of a line, by the way it heads and how far. */
export interface Leg {
	direction: Direction;
	length: number;
}

export function headingBetween(from: Point, to: Point): Direction {
	const deltaX = to.x - from.x;
	const deltaY = to.y - from.y;
	if (Math.abs(deltaX) >= Math.abs(deltaY)) return deltaX >= 0 ? 0 : 2;
	return deltaY > 0 ? 1 : 3;
}

export function legsOf(points: readonly Point[]): Leg[] {
	const legs: Leg[] = [];
	for (let index = 1; index < points.length; index++) {
		const from = points[index - 1] as Point;
		const to = points[index] as Point;
		const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
		if (length > 0) legs.push({ direction: headingBetween(from, to), length });
	}
	return legs;
}

/**
 * Two lines set off together in the same direction. Tells which one must be on the left, as seen
 * along the way, for them not to cross where they part: below zero for the first, above zero for
 * the second, and zero when they never part. Lines that turn the same way within `tolerance` of
 * each other are taken to share the turn, as they will be spaced out there too.
 */
export function compareHands(a: readonly Leg[], b: readonly Leg[], tolerance: number): number {
	let undecided = 0;
	for (let index = 0; ; index++) {
		const legA = a[index];
		const legB = b[index];
		if (!legA || !legB) return undecided;
		if (legA.direction !== legB.direction) {
			return handOf(legA.direction, legB.direction, a[index - 1]?.direction);
		}
		const nextA = a[index + 1];
		const nextB = b[index + 1];
		const difference = legA.length - legB.length;
		if (Math.abs(difference) > 0.01) {
			const early = difference < 0 ? nextA : nextB;
			const late = difference < 0 ? nextB : nextA;
			const sign = difference < 0 ? 1 : -1;
			const hand = early ? sign * turnHand(legA.direction, early.direction) : 0;
			const isShared =
				Math.abs(difference) < tolerance && early && late && early.direction === late.direction;
			if (!isShared) return hand === 0 ? undecided : hand;
			if (undecided === 0) undecided = hand;
		}
	}
}

/** Below zero for a turn to the left, above zero for one to the right. */
function turnHand(from: Direction, to: Direction): number {
	const turn = (to - from + 4) & 3;
	return turn === 1 ? 1 : turn === 3 ? -1 : 0;
}

function handOf(a: Direction, b: Direction, before: Direction | undefined): number {
	if (before === undefined) return 0;
	return Math.sign(turnHand(before, a) - turnHand(before, b));
}

/** Whether going left, as seen along the way, means a smaller coordinate. */
export function isLeftLower(direction: Direction): boolean {
	return direction === 0 || direction === 3;
}
