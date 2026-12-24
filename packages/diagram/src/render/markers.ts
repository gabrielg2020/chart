import { round } from '../geometry/round.ts';
import type { Marker, Point } from '../model/schema.ts';
import { MarkerLength, markerScale } from '../routing/markers.ts';
import type { PathPrimitive } from './types.ts';

interface MarkerStyle {
	stroke: string;
	strokeWidth: number;
	/** Fills hollow markers, so a line underneath does not show through. */
	canvas: string;
}

/** Distances are measured back from the tip (`along`) and to its left (`across`), in page units. */
type Draw = (along: number, across: number) => string;

/** Draws one end of a line. `direction` points out of the line, towards the tip. */
export function markerPrimitives(
	marker: Marker,
	tip: Point,
	direction: Point,
	style: MarkerStyle,
): PathPrimitive[] {
	if (marker === 'none') return [];
	const scale = markerScale(style.strokeWidth);
	const length = MarkerLength[marker];
	const at: Draw = (along, across) => {
		const back = along * scale;
		const side = across * scale;
		const x = tip.x - direction.x * back - direction.y * side;
		const y = tip.y - direction.y * back + direction.x * side;
		return `${round(x)} ${round(y)}`;
	};
	const strokeWidth = Math.max(1, style.strokeWidth);
	const half = strokeWidth / 2 / scale;
	const solid = (d: string): PathPrimitive => ({
		type: 'path',
		d,
		fill: style.stroke,
		stroke: 'none',
		strokeWidth: 0,
	});
	const hollow = (d: string): PathPrimitive => ({
		type: 'path',
		d,
		fill: style.canvas,
		stroke: style.stroke,
		strokeWidth,
	});
	const lines = (d: string): PathPrimitive => ({ ...hollow(d), fill: 'none' });
	const circle = (centre: number, radius: number): string => {
		const r = round(radius * scale);
		return `M${at(centre - radius, 0)}A${r} ${r} 0 0 1 ${at(centre + radius, 0)}A${r} ${r} 0 0 1 ${at(centre - radius, 0)}Z`;
	};
	const bar = (along: number): string => `M${at(along, -5.5)}L${at(along, 5.5)}`;
	const foot = `M${at(0, -5.5)}L${at(10, 0)}L${at(0, 5.5)}`;

	switch (marker) {
		case 'arrow': {
			const wing = length + 2;
			return [solid(`M${at(0, 0)}L${at(wing, -4.6)}L${at(length + 0.4, 0)}L${at(wing, 4.6)}Z`)];
		}
		case 'open-arrow':
			return [lines(`M${at(length, -4.6)}L${at(half, 0)}L${at(length, 4.6)}`)];
		case 'circle':
			return [solid(circle(length / 2, length / 2))];
		case 'open-circle':
			return [hollow(circle(length / 2, length / 2 - half))];
		case 'diamond':
			return [
				solid(
					`M${at(0, 0)}L${at(length / 2, -4.6)}L${at(length + half, 0)}L${at(length / 2, 4.6)}Z`,
				),
			];
		case 'open-diamond':
			return [
				hollow(
					`M${at(half * 1.6, 0)}L${at(length / 2, -4.2)}L${at(length, 0)}L${at(length / 2, 4.2)}Z`,
				),
			];
		case 'triangle':
			return [
				hollow(`M${at(half * 1.8, 0)}L${at(length - half, -5.4)}L${at(length - half, 5.4)}Z`),
			];
		case 'one':
			return [lines(bar(length))];
		case 'many':
			return [lines(foot)];
		case 'zero-or-one':
			return [hollow(circle(length - 4, 4)), lines(bar(5))];
		case 'one-or-many':
			return [lines(foot + bar(length - 1))];
		case 'zero-or-many':
			return [lines(foot), hollow(circle(length - 4.5, 4))];
	}
}
