import type { ChartEdge, ChartNode, Id } from '../model/schema.ts';

export interface Clipboard {
	nodes: ChartNode[];
	edges: ChartEdge[];
	/** The lines that were picked themselves, rather than copied along with the shapes they join. */
	pickedLines?: Id[];
}

export type NodeAlignment = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';
export type DistributeAxis = 'horizontal' | 'vertical';
export type StackMove = 'front' | 'back' | 'forward' | 'backward';

/** A line to draw while something lines up: upright at x for the x axis, level at y for the y axis. */
export interface Guide {
	axis: 'x' | 'y';
	at: number;
	from: number;
	to: number;
}

export interface SnapOptions {
	/** Distance between grid lines, or null to leave shapes where they are when nothing is near. */
	grid?: number | null;
	/** How close, in page units, something has to be before it pulls. */
	tolerance?: number;
}
