import { inflateRect, type Rect, rectContainsRect, unionRects } from '@chart/diagram';
import { type CanvasSize, fitRect, type Viewport } from '../state/viewport.ts';

/** The part of the page on screen. */
export function visibleRect(viewport: Viewport, canvas: CanvasSize): Rect {
	return {
		x: viewport.x,
		y: viewport.y,
		width: canvas.width / viewport.zoom,
		height: canvas.height / viewport.zoom,
	};
}

/** Puts the page on whole pixels, or thin lines blur. */
export function onWholePixels(viewport: Viewport, pixelRatio: number): Viewport {
	const step = viewport.zoom * pixelRatio;
	return {
		x: Math.round(viewport.x * step) / step,
		y: Math.round(viewport.y * step) / step,
		zoom: viewport.zoom,
	};
}

/**
 * The area to keep drawn around the view. Returns the current one for as long as it still covers
 * the view and is not far too big, so that panning rarely changes what is drawn.
 */
export function drawnAreaFor(view: Rect, current: Rect | null): Rect {
	if (current && rectContainsRect(current, view) && current.width <= view.width * 5) return current;
	return {
		x: view.x - view.width * 0.75,
		y: view.y - view.height * 0.75,
		width: view.width * 2.5,
		height: view.height * 2.5,
	};
}

/** The smallest move that brings a rectangle on screen, or null when it already is. */
export function scrollToShow(viewport: Viewport, canvas: CanvasSize, rect: Rect): Viewport | null {
	const margin = 24 / viewport.zoom;
	const view = inflateRect(visibleRect(viewport, canvas), -margin);
	if (rectContainsRect(view, rect)) return null;
	const shift = (start: number, size: number, from: number, length: number): number => {
		if (from < start || length > size) return from - start;
		return Math.max(0, from + length - (start + size));
	};
	return {
		...viewport,
		x: viewport.x + shift(view.x, view.width, rect.x, rect.width),
		y: viewport.y + shift(view.y, view.height, rect.y, rect.height),
	};
}

/** Room to leave around a chart fitted to the view, which a phone has little of. */
export function fitMargin(canvas: CanvasSize): number {
	return Math.min(canvas.width, canvas.height) < 600 ? 20 : 48;
}

/** The nearest view that shows all of a rectangle, zooming out if it must but never in. */
export function broughtIntoView(viewport: Viewport, canvas: CanvasSize, rect: Rect): Viewport {
	const fitted = fitRect(rect, canvas, fitMargin(canvas), viewport.zoom);
	if (fitted.zoom < viewport.zoom) return fitted;
	return scrollToShow(viewport, canvas, rect) ?? viewport;
}

export function centredOn(rect: Rect, canvas: CanvasSize, zoom: number): Viewport {
	return {
		x: rect.x + rect.width / 2 - canvas.width / 2 / zoom,
		y: rect.y + rect.height / 2 - canvas.height / 2 / zoom,
		zoom,
	};
}

export function between(
	from: Viewport,
	to: Viewport,
	canvas: CanvasSize,
	progress: number,
): Viewport {
	const eased = 1 - (1 - progress) ** 3;
	const zoom = from.zoom * (to.zoom / from.zoom) ** eased;
	const middle = (view: Viewport, axis: 'x' | 'y'): number =>
		view[axis] + (axis === 'x' ? canvas.width : canvas.height) / 2 / view.zoom;
	const along = (axis: 'x' | 'y'): number =>
		middle(from, axis) + (middle(to, axis) - middle(from, axis)) * eased;
	return {
		x: along('x') - canvas.width / 2 / zoom,
		y: along('y') - canvas.height / 2 / zoom,
		zoom,
	};
}

/** How much one turn of a wheel or a pinch on a trackpad zooms. */
export function wheelZoomFactor(delta: number): number {
	const most = 20;
	return Math.exp(-Math.max(-most, Math.min(most, delta)) * 0.01);
}

/** How fast to scroll while something is dragged near the side of the canvas, in pixels a frame. */
export function edgeScroll(position: number, size: number): number {
	const zone = 32;
	const fastest = 14;
	if (position < zone) return -Math.min(1, (zone - position) / zone) * fastest;
	if (position > size - zone) return Math.min(1, (position - (size - zone)) / zone) * fastest;
	return 0;
}

export function boundsOf(rects: Iterable<Rect | null>): Rect | null {
	return unionRects([...rects].filter((rect) => rect !== null));
}
