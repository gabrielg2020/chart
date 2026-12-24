import type { Point, Rect } from '@chart/diagram';
import { createStore, type StoreApi } from 'zustand/vanilla';

/** `x` and `y` are the chart coordinates at the top left of the canvas element. */
export interface Viewport {
	x: number;
	y: number;
	zoom: number;
}

export interface CanvasSize {
	width: number;
	height: number;
}

export const ZoomRange = { min: 0.1, max: 4 } as const;

export function clampZoom(zoom: number): number {
	return Math.min(ZoomRange.max, Math.max(ZoomRange.min, zoom));
}

/** Both points are measured from the top left of the canvas element. */
export function toChartPoint(viewport: Viewport, screen: Point): Point {
	return { x: viewport.x + screen.x / viewport.zoom, y: viewport.y + screen.y / viewport.zoom };
}

export function toScreenPoint(viewport: Viewport, point: Point): Point {
	return { x: (point.x - viewport.x) * viewport.zoom, y: (point.y - viewport.y) * viewport.zoom };
}

/** Changes the zoom while keeping whatever is under `screen` where it is. */
export function zoomAt(viewport: Viewport, screen: Point, zoom: number): Viewport {
	const next = clampZoom(zoom);
	const anchor = toChartPoint(viewport, screen);
	return { x: anchor.x - screen.x / next, y: anchor.y - screen.y / next, zoom: next };
}

export function panBy(viewport: Viewport, screenDelta: Point): Viewport {
	return {
		...viewport,
		x: viewport.x - screenDelta.x / viewport.zoom,
		y: viewport.y - screenDelta.y / viewport.zoom,
	};
}

export function fitRect(rect: Rect, canvas: CanvasSize, padding = 48, maxZoom = 1): Viewport {
	const zoom = clampZoom(
		Math.min(
			maxZoom,
			(canvas.width - padding * 2) / Math.max(1, rect.width),
			(canvas.height - padding * 2) / Math.max(1, rect.height),
		),
	);
	return {
		x: rect.x + rect.width / 2 - canvas.width / 2 / zoom,
		y: rect.y + rect.height / 2 - canvas.height / 2 / zoom,
		zoom,
	};
}

export interface ViewportState {
	viewport: Viewport;
	/** Size of the canvas element, kept up to date by the canvas. */
	canvas: CanvasSize;
}

export type ViewportStore = StoreApi<ViewportState>;

export function createViewportStore(): ViewportStore {
	return createStore<ViewportState>(() => ({
		viewport: { x: 0, y: 0, zoom: 1 },
		canvas: { width: 0, height: 0 },
	}));
}
