import { edgeTextSize } from '../geometry/edgeText.ts';
import {
	type ChartEdge,
	type Endpoint,
	type Id,
	type Page,
	type Point,
	type Side,
	Sides,
} from '../model/schema.ts';
import { nodeAnchor } from './anchors.ts';
import { type Box, boxesOverlap, unionBox } from './box.ts';
import {
	type ChoosePorts,
	candidatePorts,
	connect,
	endsBox,
	shiftEnds,
	smoothJogs,
	surroundingsOf,
	touchesWindow,
} from './connect.ts';
import { chooseDirect, unitVector } from './direct.ts';
import { type Effort, effortFor } from './effort.ts';
import {
	freePort,
	isAcrossSide,
	type LineEnd,
	type LineEnds,
	offsetAt,
	type Port,
	portAt,
	resolveEnds,
	sideCost,
	slideRange,
} from './ends.ts';
import { detectFlow } from './flow.ts';
import { type JoinableLine, joinLines } from './joins.ts';
import { type LabelledLine, placeLabels } from './labels.ts';
import { MarkerLength, markerGap, markerScale } from './markers.ts';
import { curveThrough, roundedPath, straightPath, traceCubics } from './path.ts';
import { directionBetween, roundPoint, samePoints, simplify } from './polyline.ts';
import { pageSolids, type Solid } from './solids.ts';
import { type Slide, type SpacedLine, spaceOutLines } from './spacing.ts';
import { type SpreadLine, spreadLines } from './spread.ts';
import { type Range, rangeBesideTitles, titlesOf } from './titles.ts';
import type { EdgeRoute, RouteMap } from './types.ts';
import { guideEnd, routeThrough } from './waypoints.ts';

/** A line with its ends decided. */
interface Course {
	points: Point[];
	source: Port;
	target: Port;
	/** Only shapes that reach into this area had a say. */
	window: Box;
	bodies: Box[];
	titles: Box[];
	/** False when there was no way around, so that the line crosses a shape. */
	isClear: boolean;
}

/** What every line has to do with. */
interface Scene {
	solids: readonly Solid[];
	effort: Effort;
}

interface Plan {
	edge: ChartEdge;
	ends: LineEnds;
	/** Worked out for itself, not copied from another line between the same shapes. */
	isLeader: boolean;
	/** The best course if there were no other lines. */
	first: Course;
	/** The course from its own place on each side. */
	final: Course;
}

interface Memory {
	page: Page;
	effort: Effort;
	solids: ReadonlyMap<Id, Solid>;
	plans: ReadonlyMap<Id, Plan>;
}

const memories = new WeakMap<RouteMap, Memory>();
const defaultStrokeWidth = 1.5;
/** Line that shows on both sides of a text on a joined line. */
const lineBesideText = 12;

/**
 * Works out where every line on a page runs. The result depends on the page alone: `previous` only
 * saves work, and lines that come out the same keep the very same route object.
 */
export function routePage(page: Page, previous?: { page: Page; routes: RouteMap }): RouteMap {
	if (previous?.page === page) return previous.routes;
	const effort = effortFor(Object.keys(page.edges).length);
	const known = previous && memories.get(previous.routes);
	// With more or less effort any line may come out differently, so nothing carries over.
	const memory = known?.effort === effort ? known : undefined;
	// Remembered courses hold on to the boxes of the shapes around them, so a shape that takes up the
	// same space as before has to stay the same object.
	const list = pageSolids(page).map((solid) => {
		const old = memory?.solids.get(solid.id);
		return old && sameSolid(old, solid) ? old : solid;
	});
	const solids = new Map(list.map((solid) => [solid.id, solid]));
	const changed = memory ? changedSolids(memory.solids, solids) : [];
	const plans = planLines(page, { solids: list, effort }, solids, memory, changed);
	const routes = finishLines(plans, { solids: list, effort }, previous);
	memories.set(routes, {
		page,
		effort,
		solids,
		plans: new Map(plans.map((plan) => [plan.edge.id, plan])),
	});
	return routes;
}

function sameSolid(a: Solid, b: Solid): boolean {
	if (a === b) return true;
	return (
		a.node.shape === b.node.shape &&
		a.node.style.cornerRadius === b.node.style.cornerRadius &&
		sameBox(a.rect, b.rect) &&
		sameBox(a.outer, b.outer) &&
		(a.title === b.title || (a.title !== null && b.title !== null && sameBox(a.title, b.title))) &&
		a.bodies.length === b.bodies.length &&
		a.bodies.every((body, index) => sameBox(body, b.bodies[index] as Box))
	);
}

function sameEnd(a: LineEnd, b: LineEnd): boolean {
	return a.stub === b.stub && a.flow === b.flow && a.solid === b.solid;
}

function sameBox(a: Box, b: Box): boolean {
	return a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;
}

/** Shapes that are new, gone or different, as they were and as they are now. */
function changedSolids(before: ReadonlyMap<Id, Solid>, after: ReadonlyMap<Id, Solid>): Solid[] {
	const changed: Solid[] = [];
	for (const [id, solid] of after) {
		const old = before.get(id);
		if (old === solid) continue;
		if (old) changed.push(old);
		changed.push(solid);
	}
	for (const [id, solid] of before) if (!after.has(id)) changed.push(solid);
	return changed;
}

function sameEndpoint(a: Endpoint, b: Endpoint): boolean {
	if (a === b) return true;
	if (a.type === 'node' && b.type === 'node') {
		return a.nodeId === b.nodeId && a.side === b.side && a.offset === b.offset;
	}
	return a.type === 'point' && b.type === 'point' && a.x === b.x && a.y === b.y;
}

function sameCourseInputs(a: ChartEdge, b: ChartEdge): boolean {
	return (
		a === b ||
		(a.routing === b.routing &&
			a.startMarker === b.startMarker &&
			a.endMarker === b.endMarker &&
			a.style.strokeWidth === b.style.strokeWidth &&
			sameEndpoint(a.source, b.source) &&
			sameEndpoint(a.target, b.target) &&
			samePoints(a.waypoints, b.waypoints))
	);
}

function planLines(
	page: Page,
	scene: Scene,
	solids: ReadonlyMap<Id, Solid>,
	memory: Memory | undefined,
	changed: readonly Solid[],
): Plan[] {
	const edges = Object.values(page.edges).sort((a, b) => (a.id < b.id ? -1 : 1));
	const isUntouched = (course: Course): boolean =>
		!changed.some((solid) => touchesWindow(solid, course.window));
	const lines = edges.flatMap((edge) => {
		const ends = resolveEnds(edge, solids);
		return ends ? [{ edge, ends }] : [];
	});
	detectFlow(lines.map(({ ends }) => ends));
	const drafts: (Omit<Plan, 'final'> & { old: Plan | undefined })[] = [];
	const leaders = new Map<string, { edge: ChartEdge; first: Course }>();
	for (const { edge, ends } of lines) {
		const known = memory?.plans.get(edge.id);
		const old =
			known &&
			sameCourseInputs(known.edge, edge) &&
			known.ends.every((end, index) => sameEnd(end, ends[index] as LineEnd))
				? known
				: undefined;
		const pair = pairKey(edge, ends);
		const leader = pair === null ? undefined : leaders.get(pair);
		let first: Course;
		if (leader) first = follow(leader, edge);
		else if (old?.isLeader && isUntouched(old.first)) first = old.first;
		else first = firstCourse(edge, ends, scene);
		if (pair !== null && !leader) leaders.set(pair, { edge, first });
		drafts.push({ edge, ends, isLeader: !leader, first, old });
	}
	const spread: SpreadLine[] = drafts.map(({ edge, ends, first }) => ({
		id: edge.id,
		ends,
		sides: [first.source.side, first.target.side],
		points: first.points,
		isDirect: isDirect(edge, ends),
		isPinned: edge.waypoints.length > 0,
		offsets: [first.source.offset, first.target.offset],
		limits: isDirect(edge, ends) || edge.waypoints.length > 0 ? [null, null] : limitsOf(first),
	}));
	spreadLines(spread);
	return drafts.map(({ edge, ends, isLeader, first, old }, index) => {
		const { sides, offsets } = spread[index] as SpreadLine;
		const uses = (course: Course): boolean =>
			course.source.side === sides[0] &&
			course.target.side === sides[1] &&
			course.source.offset === offsets[0] &&
			course.target.offset === offsets[1];
		// The final course is bent from the first one, so it only holds while that one does.
		const sameStart = ({ first: before }: Plan, now: Course): boolean =>
			before === now || (isUntouched(before) && samePoints(before.points, now.points));
		let final: Course;
		if (uses(first)) final = first;
		else if (old && uses(old.final) && isUntouched(old.final) && sameStart(old, first)) {
			final = old.final;
		} else final = finalCourse(edge, ends, first, sides, offsets, scene);
		return { edge, ends, isLeader, first, final };
	});
}

/** How far each end can move along its side before the line crosses a title it now passes. */
function limitsOf({ points, titles }: Course): [Range | null, Range | null] {
	if (titles.length === 0 || points.length < 2) return [null, null];
	return [
		rangeBesideTitles(points[0] as Point, points[1] as Point, titles),
		rangeBesideTitles(points.at(-1) as Point, points.at(-2) as Point, titles),
	];
}

/** Lines between the same two shapes choose their sides together, so that they run side by side. */
function pairKey(edge: ChartEdge, [source, target]: LineEnds): string | null {
	if (!source.solid || !target.solid || edge.waypoints.length > 0) return null;
	if (source.side !== 'auto' || target.side !== 'auto') return null;
	if (source.offset !== null || target.offset !== null) return null;
	const [a, b] = [source.solid.id, target.solid.id].sort();
	return `${edge.routing} ${a} ${b}`;
}

function follow(leader: { edge: ChartEdge; first: Course }, edge: ChartEdge): Course {
	const { first } = leader;
	if (sameEndpoint(leader.edge.source, edge.source)) return first;
	return {
		...first,
		points: [...first.points].reverse(),
		source: first.target,
		target: first.source,
	};
}

function isSelfLoop([source, target]: LineEnds): boolean {
	return source.solid !== null && source.solid === target.solid;
}

function isDirect(edge: ChartEdge, ends: LineEnds): boolean {
	return edge.routing !== 'orthogonal' && !(isSelfLoop(ends) && edge.waypoints.length === 0);
}

function firstCourse(edge: ChartEdge, ends: LineEnds, scene: Scene): Course {
	const [source, target] = ends;
	const firstBend = edge.waypoints[0];
	const lastBend = edge.waypoints.at(-1);
	if (!firstBend || !lastBend) {
		return plotCourse(edge, ends, scene, (bodies, titles) => candidatePorts(ends, bodies, titles));
	}
	return plotCourse(edge, ends, scene, (bodies) => [
		portsTowards(source, guideEnd(source, firstBend), true, bodies),
		portsTowards(target, guideEnd(target, lastBend), false, bodies),
	]);
}

function portsTowards(
	end: LineEnd,
	other: LineEnd,
	isSource: boolean,
	bodies: readonly Box[],
): Port[] {
	if (!end.solid) return [freePort(end)];
	return Sides.filter((side) => end.side === 'auto' || end.side === side).map((side) => ({
		...portAt(end, side, end.offset ?? 0.5, bodies),
		cost: sideCost(end, other, side, isSource),
	}));
}

function finalCourse(
	edge: ChartEdge,
	ends: LineEnds,
	first: Course,
	sides: [Side | null, Side | null],
	offsets: [number, number],
	scene: Scene,
): Course {
	const portsAt: ChoosePorts = (bodies) => {
		const [source, target] = ends.map((end, index): Port => {
			const side = sides[index];
			return side ? portAt(end, side, offsets[index] as number, bodies) : freePort(end);
		}) as [Port, Port];
		return [[source], [target]];
	};
	if (edge.routing === 'orthogonal' && edge.waypoints.length === 0) {
		const [[source], [target]] = portsAt(first.bodies, first.titles) as [[Port], [Port]];
		const isWorse =
			(source.isCovered && !first.source.isCovered) ||
			(target.isCovered && !first.target.isCovered);
		if (isWorse) return first;
		// Both ends of a loop on one side start out in the same place, so there is no course to shift.
		const isPinched = isSelfLoop(ends) && source.side === target.side;
		const points = isPinched
			? null
			: shiftEnds(first.points, source, target, first.bodies, first.titles);
		if (points) {
			const inTheWay = [...first.bodies, ...first.titles];
			return { ...first, points: smoothJogs(points, inTheWay), source, target };
		}
	}
	const course = plotCourse(edge, ends, scene, portsAt);
	return course.isClear || !first.isClear ? course : { ...first, window: course.window };
}

/** No shape reaches into this one, for lines that only depend on their own ends. */
const nowhere: Box = {
	left: Number.POSITIVE_INFINITY,
	top: Number.POSITIVE_INFINITY,
	right: Number.NEGATIVE_INFINITY,
	bottom: Number.NEGATIVE_INFINITY,
};

function plotCourse(
	edge: ChartEdge,
	ends: LineEnds,
	{ solids, effort }: Scene,
	choosePorts: ChoosePorts,
): Course {
	const { waypoints } = edge;
	if (isDirect(edge, ends)) {
		const [sources, targets] = choosePorts([], []);
		const [source, target] = chooseDirect(sources, targets, waypoints, edge.routing === 'curved');
		const points = [source.point, ...waypoints.map(roundPoint), target.point];
		return { points, source, target, window: nowhere, bodies: [], titles: [], isClear: true };
	}
	if (waypoints.length > 0) {
		const window = waypoints.reduce(
			(box, { x, y }) => unionBox(box, { left: x, right: x, top: y, bottom: y }),
			endsBox(ends),
		);
		const { bodies, frames } = surroundingsOf(ends, window, solids);
		const titles = titlesOf(frames);
		const [sources, targets] = choosePorts(bodies, titles);
		const checks = bodies.length * (waypoints.length + 1);
		const inTheWay = checks > effort.shapes ? [] : bodies;
		const line = routeThrough(waypoints, ends, sources, targets, inTheWay);
		return { ...line, window, bodies, titles, isClear: true };
	}
	const connection = connect(ends, solids, choosePorts, effort);
	if (connection.isSimple) return { ...connection, bodies: [], titles: [] };
	const { bodies, frames } = surroundingsOf(ends, connection.window, solids);
	const titles = titlesOf(frames);
	const points = smoothJogs(connection.points, [...bodies, ...titles]);
	return { ...connection, points, bodies, titles };
}

function finishLines(
	plans: readonly Plan[],
	{ solids, effort }: Scene,
	previous: { page: Page; routes: RouteMap } | undefined,
): RouteMap {
	const spaced = new Map<Plan, SpacedLine & JoinableLine>();
	for (const plan of plans) {
		const { edge, ends, final } = plan;
		if (edge.routing !== 'orthogonal') continue;
		spaced.set(plan, {
			id: edge.id,
			ends,
			points: final.points,
			slides: [
				slideFor(ends[0], final.source, final.bodies),
				slideFor(ends[1], final.target, final.bodies),
			],
			stubs: [stubOf(final.source), stubOf(final.target)],
			bodies: final.bodies,
			titles: final.titles,
			isPinned: edge.waypoints.length > 0,
			joins: [null, null],
			textRoom: roomForText(edge),
		});
	}
	joinLines([...spaced.values()]);
	spaceOutLines([...spaced.values()], effort);
	const drawn = plans.map((plan) => {
		const old = previous?.routes.get(plan.edge.id);
		const oldEdge = previous?.page.edges[plan.edge.id];
		const points = atLeastTwo(simplifyFor(plan, spaced.get(plan)?.points ?? plan.final.points));
		const isSame =
			old !== undefined &&
			oldEdge !== undefined &&
			sameCourseInputs(oldEdge, plan.edge) &&
			samePoints(old.points, points);
		return { plan, old, isSame, line: drawLine(plan, points, isSame ? old : undefined) };
	});
	const labels = placeLabels(
		drawn.map(({ plan, line }) => labelledLine(plan, line, spaced.get(plan)?.joins)),
		solids,
		effort,
	);
	const routes = new Map<Id, EdgeRoute>();
	for (const { plan, old, isSame, line } of drawn) {
		const { edge, final } = plan;
		const labelPoint = roundPoint(labels.get(edge.id) as Point);
		const sourceSide = final.source.side;
		const targetSide = final.target.side;
		const isUnchanged =
			isSame &&
			old !== undefined &&
			old.path === line.path &&
			old.labelPoint.x === labelPoint.x &&
			old.labelPoint.y === labelPoint.y &&
			old.sourceSide === sourceSide &&
			old.targetSide === targetSide &&
			samePoints([old.startDirection, old.endDirection], [line.startDirection, line.endDirection]);
		routes.set(edge.id, isUnchanged ? old : { ...line, labelPoint, sourceSide, targetSide });
	}
	return routes;
}

type DrawnLine = Pick<EdgeRoute, 'points' | 'path' | 'startDirection' | 'endDirection'>;

/** Bends of slanting and curved lines are kept as they are, so each still matches its waypoint. */
function simplifyFor({ edge }: Plan, points: Point[]): Point[] {
	return edge.routing === 'orthogonal' || edge.waypoints.length === 0 ? simplify(points) : points;
}

function atLeastTwo(points: Point[]): Point[] {
	return points.length === 1 ? [...points, ...points] : points;
}

function drawLine(
	{ edge, ends, final }: Plan,
	points: Point[],
	same: EdgeRoute | undefined,
): DrawnLine {
	const width = edge.style.strokeWidth ?? defaultStrokeWidth;
	const gaps = {
		start: markerGap(edge.startMarker, width),
		end: markerGap(edge.endMarker, width),
	};
	if (edge.routing === 'curved') {
		const guide = edge.waypoints.length > 0 ? points : [points[0], points.at(-1)];
		const leaving = unitVector(final.source);
		const arriving = unitVector(final.target);
		const reach = isSelfLoop(ends) ? ends[0].stub * 2 : 0;
		const curve = curveThrough(guide as Point[], leaving, arriving, gaps, reach);
		return { points: guide as Point[], ...curve };
	}
	const [first, second] = points as [Point, Point];
	const last = points.at(-1) as Point;
	return {
		points,
		path: same?.path ?? (edge.routing === 'straight' ? straightPath : roundedPath)(points, gaps),
		startDirection: roundVector(directionBetween(second, first, { x: -1, y: 0 })),
		endDirection: roundVector(directionBetween(points.at(-2) as Point, last, { x: 1, y: 0 })),
	};
}

/** Keeps minus zero out, which would make equal directions look different. */
function roundVector({ x, y }: Point): Point {
	return { x: x + 0, y: y + 0 };
}

function labelledLine(
	{ edge }: Plan,
	line: DrawnLine,
	joins: JoinableLine['joins'] = [null, null],
): LabelledLine {
	const width = edge.style.strokeWidth ?? defaultStrokeWidth;
	const reach = (marker: ChartEdge['startMarker']): number =>
		MarkerLength[marker] * markerScale(width);
	const { points } = line;
	return {
		edge,
		trace:
			edge.routing === 'curved'
				? traceCubics(line.path, points[0] as Point, points.at(-1) as Point).points
				: points,
		markers: [reach(edge.startMarker), reach(edge.endMarker)],
		isJoined: [joins[0] !== null, joins[1] !== null],
	};
}

function roomForText(edge: ChartEdge): JoinableLine['textRoom'] {
	const { width, height } = edgeTextSize(edge);
	if (width === 0) return { sideways: 0, upright: 0 };
	const scale = markerScale(edge.style.strokeWidth ?? defaultStrokeWidth);
	const marker = Math.max(MarkerLength[edge.startMarker], MarkerLength[edge.endMarker]) * scale;
	return {
		sideways: width + marker + lineBesideText * 2,
		upright: height + marker + lineBesideText * 2,
	};
}

function stubOf({ point, stub }: Port): number {
	return Math.abs(point.x - stub.x) + Math.abs(point.y - stub.y);
}

function slideFor(end: LineEnd, port: Port, bodies: readonly Box[]): Slide | null {
	const { solid, offset } = end;
	const { side, point } = port;
	if (!solid || !side || offset !== null) return null;
	const isPartlyCovered = bodies.some(
		(body) => !solid.bodies.includes(body) && body !== solid.rect && boxesOverlap(body, solid.rect),
	);
	if (isPartlyCovered && !solid.isContainer) return null;
	const at = isAcrossSide(side) ? point.y : point.x;
	const range = slideRange(solid, side);
	return {
		isUpright: !isAcrossSide(side),
		from: Math.min(at, range.from),
		to: Math.max(at, range.to),
		place: (along) => roundPoint(nodeAnchor(solid.node, side, offsetAt(solid, side, along))),
		own: solid.isContainer ? [solid.rect] : solid.bodies,
	};
}
