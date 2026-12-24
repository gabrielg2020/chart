import type { Guide, Id, Point, Rect, Side } from '@chart/diagram';
import { createStore, type StoreApi } from 'zustand/vanilla';

export type GestureName =
	'pan' | 'pinch' | 'marquee' | 'move' | 'resize' | 'line' | 'bend' | 'label' | 'drop';

/** The shape a line being drawn would join if it were let go now. */
export interface ConnectTarget {
	nodeId: Id;
	/** Null means anywhere on the shape, and the router picks the side. */
	side: Side | null;
	at: Point;
}

export interface OpenPicker {
	at: Point;
	/** Shape that the new one will be joined to, to suggest what usually goes with it. */
	from: string | undefined;
	onPick: (shapeId: string) => void;
	onClose: () => void;
}

/** What only matters on screen: nothing here is saved or undone. */
export interface CanvasUiState {
	gesture: GestureName | null;
	cursor: string;
	/** Shape or line under the pointer. */
	hovered: Id | null;
	/** Shape showing its connection points. */
	connectable: Id | null;
	hoveredSide: Side | null;
	guides: readonly Guide[];
	marquee: Rect | null;
	/** Container that whatever is being dragged would land in. */
	dropTarget: Id | null;
	connectTarget: ConnectTarget | null;
	/** Group whose shapes are picked one at a time. */
	insideGroup: Id | null;
	/** Shape being dragged from the panel while it is not over the canvas, in window coordinates. */
	carried: { shapeId: string; at: Point } | null;
	/** Open shape picker, in window coordinates. */
	picker: OpenPicker | null;
	/** Open context menu, in window coordinates. */
	menu: { at: Point; chartPoint: Point } | null;
	/** Part of the page worth drawing. Wider than the view, so it changes only now and then. */
	drawnArea: Rect | null;
	/** Read out by screen readers when it changes. */
	announcement: string;
}

export type CanvasUiStore = StoreApi<CanvasUiState>;

export const RestingUi = {
	gesture: null,
	cursor: 'default',
	hovered: null,
	connectable: null,
	hoveredSide: null,
	guides: [],
	marquee: null,
	dropTarget: null,
	connectTarget: null,
} satisfies Partial<CanvasUiState>;

export function createCanvasUi(): CanvasUiStore {
	return createStore<CanvasUiState>(() => ({
		...RestingUi,
		insideGroup: null,
		carried: null,
		picker: null,
		menu: null,
		drawnArea: null,
		announcement: '',
	}));
}
