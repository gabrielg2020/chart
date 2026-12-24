import type { Marker } from '../model/schema.ts';

/** How far each marker reaches along its line, measured from the tip, for a line of normal width. */
export const MarkerLength: Record<Marker, number> = {
	none: 0,
	arrow: 9,
	'open-arrow': 8,
	circle: 8,
	'open-circle': 8,
	diamond: 14,
	'open-diamond': 14,
	triangle: 11,
	one: 8,
	many: 11,
	'zero-or-one': 16,
	'one-or-many': 15,
	'zero-or-many': 19,
};

/** Markers with a closed outline. The line stops at their back so it never shows through. */
const closedMarkers: ReadonlySet<Marker> = new Set([
	'arrow',
	'circle',
	'open-circle',
	'diamond',
	'open-diamond',
	'triangle',
]);

const normalStrokeWidth = 1.5;

/** Markers grow with thick lines, but not as fast, so a heavy line does not get a huge arrowhead. */
export function markerScale(strokeWidth: number): number {
	return strokeWidth <= normalStrokeWidth ? 1 : 1 + (strokeWidth - normalStrokeWidth) * 0.35;
}

/** How much of the line to leave out at an end so its marker stays clean. */
export function markerGap(marker: Marker, strokeWidth: number): number {
	return closedMarkers.has(marker) ? MarkerLength[marker] * markerScale(strokeWidth) : 0;
}
