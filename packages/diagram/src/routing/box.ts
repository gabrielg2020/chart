import type { Rect } from '../geometry/rect.ts';
import type { Point, Side } from '../model/schema.ts';

/** A rectangle by its edges, which is what routing compares all the time. */
export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** Quarter turns clockwise from pointing right, so `direction ^ 2` is the opposite way. */
export type Direction = 0 | 1 | 2 | 3;

export const DirectionX: readonly number[] = [1, 0, -1, 0];
export const DirectionY: readonly number[] = [0, 1, 0, -1];

const outwardDirections: Record<Side, Direction> = { right: 0, bottom: 1, left: 2, top: 3 };

export function outwardDirection(side: Side): Direction {
	return outwardDirections[side];
}

export function oppositeDirection(direction: Direction): Direction {
	return (direction ^ 2) as Direction;
}

export function isHorizontal(direction: Direction): boolean {
	return (direction & 1) === 0;
}

export function boxOf(rect: Rect): Box {
	return {
		left: rect.x,
		top: rect.y,
		right: rect.x + rect.width,
		bottom: rect.y + rect.height,
	};
}

export function inflateBox(box: Box, by: number): Box {
	return {
		left: box.left - by,
		top: box.top - by,
		right: box.right + by,
		bottom: box.bottom + by,
	};
}

export function unionBox(a: Box, b: Box): Box {
	return {
		left: Math.min(a.left, b.left),
		top: Math.min(a.top, b.top),
		right: Math.max(a.right, b.right),
		bottom: Math.max(a.bottom, b.bottom),
	};
}

export function boxesOverlap(a: Box, b: Box): boolean {
	return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

export function boxContainsBox(outer: Box, inner: Box): boolean {
	return (
		inner.left >= outer.left &&
		inner.top >= outer.top &&
		inner.right <= outer.right &&
		inner.bottom <= outer.bottom
	);
}

export function boxContainsPoint(box: Box, point: Point): boolean {
	return point.x > box.left && point.x < box.right && point.y > box.top && point.y < box.bottom;
}

export function roundCoordinate(value: number): number {
	return Math.round(value * 100) / 100;
}
