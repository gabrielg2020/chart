import { type ChartEdge, type EdgeRoute, edgeTextLayout, type Point } from '@chart/diagram';

function distance(a: Point, b: Point): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Which bend set by hand is at a point, as its place in the list. */
export function waypointAt(edge: ChartEdge, point: Point, reach: number): number | null {
	const index = edge.waypoints.findIndex((waypoint) => distance(waypoint, point) <= reach);
	return index === -1 ? null : index;
}

/** How far a point is from a straight run. */
function distanceToRun(point: Point, from: Point, to: Point): number {
	const length = distance(from, to);
	if (length === 0) return distance(point, from);
	const along =
		((point.x - from.x) * (to.x - from.x) + (point.y - from.y) * (to.y - from.y)) / length ** 2;
	const t = Math.max(0, Math.min(1, along));
	return distance(point, { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
}

/**
 * The line without the bend at a point, or null when there is none that was made by hand. On a
 * right-angled line what is stored holds a run in place, so the corners at either end of it count.
 */
export function withoutBendAt(
	edge: ChartEdge,
	route: EdgeRoute,
	point: Point,
	reach: number,
): ChartEdge | null {
	const remove = (index: number): ChartEdge => ({
		...edge,
		waypoints: edge.waypoints.toSpliced(index, 1),
	});
	const direct = waypointAt(edge, point, reach);
	if (direct !== null) return remove(direct);
	if (edge.routing !== 'orthogonal') return null;
	const corner = route.points.findIndex(
		(bend, index) => index > 0 && index < route.points.length - 1 && distance(bend, point) <= reach,
	);
	if (corner === -1) return null;
	const runs = [corner - 1, corner].map(
		(index) => [route.points[index], route.points[index + 1]] as [Point, Point],
	);
	const held = edge.waypoints.findIndex((waypoint) =>
		runs.some(([from, to]) => distanceToRun(waypoint, from, to) < 1),
	);
	return held === -1 ? null : remove(held);
}

export interface RunGrip {
	at: Point;
	isUpright: boolean;
	/** The owner has moved this run, so it stays where it was put. */
	isHeld: boolean;
}

const shortestRunWithGrip = 36;
const roomBesideText = 10;

/** The middle of what the text of the line leaves free of a run, or null when that is too little. */
function freeMiddle(
	from: number,
	to: number,
	text: { from: number; to: number } | null,
	needed: number,
): number | null {
	const [start, end] = [Math.min(from, to), Math.max(from, to)];
	const pieces =
		text && text.from < end && text.to > start
			? [
					{ start, end: text.from },
					{ start: text.to, end },
				]
			: [{ start, end }];
	const [longest] = pieces.sort((a, b) => b.end - b.start - (a.end - a.start));
	if (!longest || longest.end - longest.start < needed) return null;
	return (longest.start + longest.end) / 2;
}

/** Where to show that a run of a right-angled line can be dragged. */
export function runGrips(edge: ChartEdge, route: EdgeRoute, zoom: number): RunGrip[] {
	if (edge.routing !== 'orthogonal') return [];
	const { covers } = edgeTextLayout(edge, route);
	const room = roomBesideText / zoom;
	return route.points.slice(1).flatMap((to, index) => {
		const from = route.points[index] as Point;
		if (distance(from, to) * zoom < shortestRunWithGrip) return [];
		const isUpright = Math.abs(from.x - to.x) < Math.abs(from.y - to.y);
		const [along, across] = isUpright ? (['y', 'x'] as const) : (['x', 'y'] as const);
		const size = isUpright ? 'height' : 'width';
		const depth = isUpright ? 'width' : 'height';
		const isUnderText =
			covers && from[across] > covers[across] && from[across] < covers[across] + covers[depth];
		const text = isUnderText
			? { from: covers[along] - room, to: covers[along] + covers[size] + room }
			: null;
		const middle = freeMiddle(from[along], to[along], text, shortestRunWithGrip / 2 / zoom);
		if (middle === null) return [];
		return {
			at: isUpright ? { x: from.x, y: middle } : { x: middle, y: from.y },
			isUpright,
			isHeld: edge.waypoints.some((waypoint) => distanceToRun(waypoint, from, to) < 1),
		};
	});
}
