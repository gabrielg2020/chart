import { type Id, type Point, rectFromPoints, withGroups } from '@chart/diagram';
import type { CanvasController } from '../CanvasController.ts';
import { elementsInRect } from '../hitTest.ts';
import type { Gesture, PointerInput } from './types.ts';

export function panGesture(controller: CanvasController, start: PointerInput): Gesture {
	const { viewport } = controller.stores.viewport.getState();
	return {
		name: 'pan',
		cursor: 'grabbing',
		move: ({ screen }) =>
			controller.setViewport({
				...viewport,
				x: viewport.x - (screen.x - start.screen.x) / viewport.zoom,
				y: viewport.y - (screen.y - start.screen.y) / viewport.zoom,
			}),
		finish: () => {},
		cancel: () => {},
	};
}

/** Drags out a box and selects what it touches. With Shift it adds to what is already selected. */
export function marqueeGesture(controller: CanvasController, start: PointerInput): Gesture {
	const { actions, getState } = controller.stores.editor;
	const before = getState().selection;
	const kept: ReadonlySet<Id> = start.shift || start.ctrl ? before : new Set();
	return {
		name: 'marquee',
		cursor: 'default',
		scrollsAtEdges: true,
		move(input) {
			const marquee = rectFromPoints(start.chart, input.chart);
			const { page, routes } = controller;
			const touched = withGroups(page, elementsInRect(page, routes, marquee));
			const next = new Set([...kept, ...touched]);
			const { selection } = getState();
			const still = [...selection].filter((id) => next.has(id));
			// What the box reached first stays first, as Connect joins shapes in that order.
			if (next.size !== selection.size || still.length < selection.size) {
				actions.select([...still, ...next]);
			}
			controller.ui.setState({ marquee });
		},
		finish: () => {},
		cancel: () => actions.select(before),
	};
}

export interface Pinch {
	fingers: [Point, Point];
}

function middle([a, b]: Pinch['fingers']): Point {
	return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function spread([a, b]: Pinch['fingers']): number {
	return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
}

/** Keeps the same spots on the page under two fingers. */
export function pinchView(
	from: { x: number; y: number; zoom: number },
	start: Pinch['fingers'],
	now: Pinch['fingers'],
	limit: (zoom: number) => number,
): { x: number; y: number; zoom: number } {
	const zoom = limit((from.zoom * spread(now)) / spread(start));
	const held = middle(start);
	const at = middle(now);
	return {
		x: from.x + held.x / from.zoom - at.x / zoom,
		y: from.y + held.y / from.zoom - at.y / zoom,
		zoom,
	};
}
