import type { Id, Point, Side } from '../model/schema.ts';

export interface EdgeRoute {
	/** Every point the line passes through, ends included. Curves use these as their guide. */
	points: Point[];
	/** SVG path data for the line, already shortened where a marker needs room. */
	path: string;
	/** Centre of the text. */
	labelPoint: Point;
	/** Unit vectors pointing out of the line at each end, for turning markers. */
	startDirection: Point;
	endDirection: Point;
	sourceSide: Side | null;
	targetSide: Side | null;
}

export type RouteMap = ReadonlyMap<Id, EdgeRoute>;
