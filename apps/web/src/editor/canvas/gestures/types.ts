import type { Point } from '@chart/diagram';
import type { GestureName } from '../canvasUi.ts';

export interface PointerInput {
	/** Position on the page. */
	chart: Point;
	/** Pixels from the top left of the canvas element. */
	screen: Point;
	shift: boolean;
	alt: boolean;
	ctrl: boolean;
}

/** One press-and-drag, from the moment it moves until it is let go or cancelled. */
export interface Gesture {
	name: GestureName;
	cursor?: string;
	/** Scrolls the view while the pointer is held near the side of the canvas. */
	scrollsAtEdges?: boolean;
	/** Called on every movement, and again when a modifier key or the view changes. */
	move(input: PointerInput): void;
	finish(input: PointerInput): void;
	cancel(): void;
}

export function distanceBetween(a: Point, b: Point): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

export function subtract(a: Point, b: Point): Point {
	return { x: a.x - b.x, y: a.y - b.y };
}
