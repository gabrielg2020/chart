/** Shapes snap to multiples of this while dragging, in chart units. */
export const GridSize = 10;

/** Distances on screen, in pixels, that stay the same at every zoom. */
export const Reach = {
	/** How far from a thin line a click still counts. */
	line: { mouse: 6, touch: 14 },
	handle: { mouse: 8, touch: 20 },
	connectionPoint: { mouse: 10, touch: 18 },
	/** How near the outline a line snaps to one side of a shape. */
	side: 12,
	/** How near something has to be to line up with it. */
	snap: 6,
	/** Movement before a press turns into a drag. */
	drag: { mouse: 4, touch: 8 },
} as const;

type ReachKind = 'line' | 'handle' | 'connectionPoint';

/** Below this zoom a finger would cover more and more of the chart, so it reaches less far. */
const fullReachFrom = 0.5;

/** How near counts as touching, in chart units. */
export function reachAt(kind: ReachKind, isTouch: boolean, zoom: number): number {
	const { mouse, touch } = Reach[kind];
	const onScreen = isTouch ? Math.max(mouse, touch * Math.min(1, zoom / fullReachFrom)) : mouse;
	return onScreen / zoom;
}

/** A shape smaller than this on screen is given room around it for a finger. */
export const SmallestTouchTarget = 36;

/** How far outside a shape its connection points sit, clear of the resize handles. */
export const ConnectionPointGap = 16;

export const LongPressInMs = 500;
export const DoubleClickInMs = 400;
