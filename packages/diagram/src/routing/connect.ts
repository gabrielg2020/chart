import { type Point, type Side, Sides } from '../model/schema.ts';
import { sideInset } from './anchors.ts';
import {
	type Box,
	boxContainsBox,
	boxContainsPoint,
	boxesOverlap,
	inflateBox,
	oppositeDirection,
	roundCoordinate,
	unionBox,
} from './box.ts';
import { centreRuns } from './channel.ts';
import type { Effort } from './effort.ts';
import {
	directionOf,
	freePort,
	isAcrossSide,
	type LineEnd,
	type LineEnds,
	offsetAt,
	type Port,
	portAt,
	sideCost,
	sideSpan,
	slideRange,
} from './ends.ts';
import { BendCost, Margin, RouteGrid, type SearchGoal, type SearchStart } from './grid.ts';
import { hasRetreat, simplify, withoutRetreats } from './polyline.ts';
import type { Solid } from './solids.ts';
import { besideTitles, type Range, titlesOf } from './titles.ts';
import { type GuidedLine, routeThrough } from './waypoints.ts';

/** A right-angled line between two ends, before lines are spread out from each other. */
export interface Connection {
	points: Point[];
	source: Port;
	target: Port;
	/** Only shapes that reach into this area had a say in the line. */
	window: Box;
	/** False when there was no way around, so that the line crosses a shape. */
	isClear: boolean;
	/** Took the shortest way without looking what is there. */
	isSimple?: boolean;
}

/** Picks the places where a line may meet its shapes, given what is around. */
export type ChoosePorts = (bodies: readonly Box[], titles: readonly Box[]) => [Port[], Port[]];

export interface Surroundings {
	bodies: Box[];
	/** One box around each shape and its text, which is where lines may pass by. */
	outers: Box[];
	frames: Solid[];
}

/** A window that every change falls in, for lines that anything on the page may affect. */
const wholePage: Box = {
	left: Number.NEGATIVE_INFINITY,
	top: Number.NEGATIVE_INFINITY,
	right: Number.POSITIVE_INFINITY,
	bottom: Number.POSITIVE_INFINITY,
};
const windowPads = [90, 320, Number.POSITIVE_INFINITY] as const;
const corridorPad = 3;
/** Going out of the window and back takes two more bends than the best line could have. */
const leastDetour = BendCost * 2;
/** A clear line this close to the best imaginable is not worth a search of a larger area. */
const goodEnough = 1.2;
const grid = new RouteGrid();

export function touchesWindow({ outer }: Solid, window: Box): boolean {
	return (
		outer.left - Margin < window.right &&
		outer.right + Margin > window.left &&
		outer.top - Margin < window.bottom &&
		outer.bottom + Margin > window.top
	);
}

/** What the line has to avoid within an area. Shapes that hold one of its ends do not count. */
export function surroundingsOf(
	ends: LineEnds,
	window: Box,
	solids: readonly Solid[],
): Surroundings {
	const surroundings: Surroundings = { bodies: [], outers: [], frames: [] };
	const { bodies, outers, frames } = surroundings;
	for (const solid of solids) {
		if (!touchesWindow(solid, window)) continue;
		const end = ends[0].solid === solid ? ends[0] : ends[1].solid === solid ? ends[1] : null;
		if (solid.isContainer) {
			if (end && !end.isInward) {
				bodies.push(solid.rect);
				outers.push(solid.rect);
			} else frames.push(solid);
		} else if (end ? !end.isInward && !holdsFreeEnd(solid, ends) : !holdsAnEnd(solid, ends)) {
			bodies.push(...solid.bodies);
			outers.push(solid.outer);
		}
	}
	return surroundings;
}

function holdsFreeEnd(solid: Solid, ends: LineEnds): boolean {
	return ends.some((end) => !end.solid && boxContainsPoint(solid.outer, end.centre));
}

function holdsAnEnd(solid: Solid, ends: LineEnds): boolean {
	return (
		holdsFreeEnd(solid, ends) ||
		ends.some((end) => end.solid !== null && boxContainsBox(solid.rect, end.solid.rect))
	);
}

/** The box around both ends. */
export function endsBox(ends: LineEnds): Box {
	const boxOfEnd = ({ solid, centre }: LineEnd): Box =>
		solid ? solid.outer : { left: centre.x, right: centre.x, top: centre.y, bottom: centre.y };
	return unionBox(boxOfEnd(ends[0]), boxOfEnd(ends[1]));
}

/** The best place to meet each side a line may use. */
export function candidatePorts(
	ends: LineEnds,
	bodies: readonly Box[],
	titles: readonly Box[],
): [Port[], Port[]] {
	const portsFor = (index: 0 | 1): Port[] => {
		const end = ends[index];
		const other = ends[1 - index] as LineEnd;
		if (!end.solid) return [freePort(end)];
		const { solid } = end;
		return Sides.filter((side) => end.side === 'auto' || end.side === side).map((side) => {
			const port = portAt(end, side, end.offset ?? 0.5, bodies);
			if (end.offset !== null) return { ...port, cost: sideCost(end, other, side, index === 0) };
			const aligned = alignedRange(end, side, other);
			const span = sideSpan(solid, side);
			const wanted = aligned?.at ?? span.from + span.length / 2;
			const range = aligned ?? slideRange(solid, side);
			const ahead = stretchAhead(end, side, other, aligned !== null);
			const at = besideTitles(wanted, range, ahead, isAcrossSide(side), titles);
			const placed =
				aligned || at !== wanted ? portAt(end, side, offsetAt(solid, side, at), bodies) : port;
			placed.wanted = at === wanted ? null : wanted;
			placed.cost = sideCost(end, other, side, index === 0);
			return placed;
		});
	};
	const ports: [Port[], Port[]] = [portsFor(0), portsFor(1)];
	return ends[0].solid && ends[0].solid === ends[1].solid ? loopPorts(ports) : ports;
}

/** The stretch that a line is likely to cover straight out of a side, before it turns. */
function stretchAhead(end: LineEnd, side: Side, other: LineEnd, isStraight: boolean): Range {
	const isAcross = isAcrossSide(side);
	const isForward = directionOf(end, side) < 2;
	const { rect } = end.solid as Solid;
	const start = rect[side];
	let goal = isAcross ? other.centre.x : other.centre.y;
	if (isStraight && other.solid && !other.isInward) {
		const { rect: far } = other.solid;
		if (isAcross) goal = isForward ? far.left : far.right;
		else goal = isForward ? far.top : far.bottom;
	}
	const nearest = start + (isForward ? 1 : -1) * end.stub * 2;
	if (isForward) return { from: start, to: isStraight ? goal : Math.max(goal, nearest) };
	return { from: isStraight ? goal : Math.min(goal, nearest), to: start };
}

/** A line back to its own shape needs two different sides, or it would have no length. */
function loopPorts([sources, targets]: [Port[], Port[]]): [Port[], Port[]] {
	let best: [Port[], Port[]] = [sources, targets];
	let bestCost = Number.POSITIVE_INFINITY;
	for (const source of sources) {
		for (const target of targets) {
			const cost = source.cost + source.cramped + target.cost + target.cramped;
			if (source.side === target.side || cost >= bestCost) continue;
			best = [[source], [target]];
			bestCost = cost;
		}
	}
	return best;
}

/** The side that a line leaving `side` straight ahead would run into. */
function facingSide(end: LineEnd, side: Side, other: LineEnd): Side | undefined {
	const arriving = oppositeDirection(directionOf(end, side));
	return Sides.find(
		(candidate) =>
			directionOf(other, candidate) === arriving &&
			(other.side === 'auto' || other.side === candidate),
	);
}

/** Where to meet both sides so that the line is straight, or null when they are too far apart. */
function alignedRange(end: LineEnd, side: Side, other: LineEnd): (Range & { at: number }) | null {
	if (end.solid === other.solid) return null;
	const isAcross = isAcrossSide(side);
	const own = reachAlong(end, side);
	const facing = other.solid ? facingSide(end, side, other) : side;
	if (!facing) return null;
	const across = other.solid
		? reachAlong(other, facing)
		: { from: 0, to: 0, middle: 0, weight: 1e6 };
	if (!other.solid) {
		const at = isAcross ? other.centre.y : other.centre.x;
		across.from = at;
		across.to = at;
		across.middle = at;
	}
	const low = Math.max(own.from, across.from);
	const high = Math.min(own.to, across.to);
	if (low > high) return null;
	const middle =
		(own.middle * own.weight + across.middle * across.weight) / (own.weight + across.weight);
	return { from: low, to: high, at: roundCoordinate(Math.min(high, Math.max(low, middle))) };
}

interface Reach {
	from: number;
	to: number;
	middle: number;
	/** Small shapes keep their lines close to the middle, large ones give way. */
	weight: number;
}

function reachAlong(end: LineEnd, side: Side): Reach {
	const solid = end.solid as Solid;
	const span = sideSpan(solid, side);
	if (end.offset !== null) {
		const at = span.from + span.length * end.offset;
		return { from: at, to: at, middle: at, weight: 1 };
	}
	const { from, to } = slideRange(solid, side);
	const pointedness = 1 + sideInset(solid.node, side) / span.length;
	const weight = end.isInward ? 1e-9 : pointedness / span.length ** 2;
	return { from, to, middle: span.from + span.length / 2, weight };
}

export function connect(
	ends: LineEnds,
	solids: readonly Solid[],
	choosePorts: ChoosePorts,
	effort: Effort,
): Connection {
	const base = endsBox(ends);
	const everything = solids.reduce((box, solid) => unionBox(box, solid.outer), base);
	const limits = inflateBox(everything, Margin * 3);
	let best: { points: Point[]; source: Port; target: Port; cost: number } | null = null;
	let window = base;
	let isPageWide = true;
	let seen = 0;
	let simple: GuidedLine | null = null;
	for (const pad of windowPads) {
		if (best && pad === Number.POSITIVE_INFINITY) {
			isPageWide = false;
			break;
		}
		window = inflateBox(base, pad);
		isPageWide = pad === Number.POSITIVE_INFINITY || boxContainsBox(window, limits);
		if (isPageWide) window = limits;
		const surroundings = surroundingsOf(ends, window, solids);
		const count = surroundings.bodies.length + surroundings.frames.length;
		if (count === seen) continue;
		const { bodies, frames } = surroundings;
		const titles = titlesOf(frames);
		const [sources, targets] = choosePorts(bodies, titles);
		const straight = straightLine(sources, targets, bodies, titles);
		if (straight) return straight;
		window = coverPorts(window, sources, targets);
		if (count > effort.shapes) {
			simple = seen === 0 ? simpleLine(ends, sources, targets) : null;
			break;
		}
		seen = count;
		const problem = buildProblem(window, surroundings, sources, targets, effort, false);
		const result = grid.search(problem.starts, problem.goals, effort);
		if (grid.isSpent) {
			simple = simpleLine(ends, sources, targets);
			break;
		}
		if (result && (!best || result.cost < best.cost - 1)) {
			const source = sources[problem.sourceOf[result.start] as number] as Port;
			const target = targets[problem.targetOf[result.goal] as number] as Port;
			const points = fullPoints(source, result.points, target);
			best = { points: centreRuns(points, bodies, frames), source, target, cost: result.cost };
		}
		if (result && result.cost <= result.bound * goodEnough + pad * 2 + leastDetour) {
			isPageWide = false;
			break;
		}
		if (!result && grid.reach(problem.starts, problem.goals) === 'enclosed') {
			isPageWide = false;
			break;
		}
		if (isPageWide) break;
	}
	const searched = isPageWide ? wholePage : window;
	if (!best && simple) return { ...simple, window: searched, isClear: false, isSimple: true };
	if (!best) return trespass(ends, solids, searched, choosePorts, effort);
	return {
		points: best.points,
		source: best.source,
		target: best.target,
		window: searched,
		isClear: true,
	};
}

/** The shortest right-angled line that keeps clear of its own two shapes, whatever else it crosses. */
function simpleLine(
	ends: LineEnds,
	sources: readonly Port[],
	targets: readonly Port[],
): GuidedLine {
	return routeThrough([], ends, sources, targets, []);
}

/** There is no clear way, so take the one that crosses as little as possible. */
function trespass(
	ends: LineEnds,
	solids: readonly Solid[],
	searched: Box,
	choosePorts: ChoosePorts,
	effort: Effort,
): Connection {
	const near = inflateBox(endsBox(ends), windowPads[0]);
	const surroundings = surroundingsOf(ends, near, solids);
	const { bodies, frames } = surroundings;
	const [sources, targets] = choosePorts(bodies, titlesOf(frames));
	const area = coverPorts(near, sources, targets);
	const problem = buildProblem(area, surroundings, sources, targets, effort, true);
	const result = grid.search(problem.starts, problem.goals, effort);
	const window = unionBox(searched, area);
	if (!result)
		return { ...simpleLine(ends, sources, targets), window, isClear: false, isSimple: true };
	const source = sources[problem.sourceOf[result.start] as number] as Port;
	const target = targets[problem.targetOf[result.goal] as number] as Port;
	const points = centreRuns(fullPoints(source, result.points, target), bodies, frames);
	return { points, source, target, window, isClear: false };
}

function coverPorts(window: Box, sources: readonly Port[], targets: readonly Port[]): Box {
	return [...sources, ...targets].reduce(
		(box, { stub }) => unionBox(box, { left: stub.x, right: stub.x, top: stub.y, bottom: stub.y }),
		window,
	);
}

interface Problem {
	starts: SearchStart[];
	goals: SearchGoal[];
	/** Which port each start and goal belongs to. A free end has a start for each direction. */
	sourceOf: number[];
	targetOf: number[];
}

const allDirections = [0, 1, 2, 3] as const;

function buildProblem(
	window: Box,
	surroundings: Surroundings,
	sources: readonly Port[],
	targets: readonly Port[],
	{ gridLines }: Effort,
	mayTrespass: boolean,
): Problem {
	const problem: Problem = { starts: [], goals: [], sourceOf: [], targetOf: [] };
	sources.forEach((port, index) => {
		const cost = port.cost + port.cramped;
		for (const direction of port.direction === null ? allDirections : [port.direction]) {
			problem.starts.push({ ...port.stub, direction, cost });
			problem.sourceOf.push(index);
		}
	});
	targets.forEach((port, index) => {
		const direction = port.direction === null ? null : oppositeDirection(port.direction);
		problem.goals.push({ ...port.stub, direction, cost: port.cost + port.cramped });
		problem.targetOf.push(index);
	});
	const ports = [...sources, ...targets];
	grid.build({
		window,
		...surroundings,
		xs: ports.map((port) => port.stub.x),
		ys: ports.map((port) => port.stub.y),
		mayTrespass,
		mostLines: gridLines,
	});
	return problem;
}

function fullPoints(source: Port, middle: readonly Point[], target: Port): Point[] {
	return withoutRetreats([source.point, ...middle, target.point]);
}

function straightPoints(source: Port, target: Port): Point[] {
	return [source.point, target.point];
}

const adaptPad = 6;
const shortestRun = 8;

/**
 * Moves the ends of a line to new places on the same sides and keeps the rest of its course.
 * Returns null when that would run into something, cross another title, or bend back on itself.
 */
export function shiftEnds(
	points: readonly Point[],
	source: Port,
	target: Port,
	bodies: readonly Box[],
	titles: readonly Box[],
): Point[] | null {
	const last = points.length - 1;
	if (last < 2) return null;
	const shifted = points.map((point) => ({ ...point }));
	const firstIsAcross = points[0]?.y === points[1]?.y;
	const lastIsAcross = points[last - 1]?.y === points[last]?.y;
	if (last === 2 && firstIsAcross === lastIsAcross) return null;
	const second = shifted[1] as Point;
	const beforeLast = shifted[last - 1] as Point;
	if (firstIsAcross) second.y = source.point.y;
	else second.x = source.point.x;
	if (lastIsAcross) beforeLast.y = target.point.y;
	else beforeLast.x = target.point.x;
	shifted[0] = source.point;
	shifted[last] = target.point;
	for (const index of new Set([0, 1, last - 2, last - 1])) {
		const from = shifted[index] as Point;
		const to = shifted[index + 1] as Point;
		const oldFrom = points[index] as Point;
		const oldTo = points[index + 1] as Point;
		const length = from.x === to.x ? to.y - from.y : to.x - from.x;
		const oldLength = oldFrom.x === oldTo.x ? oldTo.y - oldFrom.y : oldTo.x - oldFrom.x;
		if (length * oldLength <= 0 || Math.abs(length) < shortestRun) return null;
		const start = index === 0 ? source.base : from;
		const end = index === last - 1 ? target.base : to;
		const strip = stripAlong(start, end, from.y === to.y, adaptPad);
		if (bodies.some((body) => boxesOverlap(body, strip))) return null;
		const before = stripAlong(oldFrom, oldTo, oldFrom.y === oldTo.y, corridorPad);
		const now = stripAlong(from, to, from.y === to.y, corridorPad);
		if (titles.some((title) => boxesOverlap(title, now) && !boxesOverlap(title, before))) {
			return null;
		}
	}
	return shifted;
}

const smallJog = 16;

/**
 * Takes out little steps to the side, by bringing the run on one side of a step level with the
 * other. Runs that are attached to a shape stay where they are.
 */
export function smoothJogs(points: readonly Point[], bodies: readonly Box[]): Point[] {
	let line = [...points];
	for (let index = 1; index + 2 < line.length; index++) {
		const start = line[index] as Point;
		const end = line[index + 1] as Point;
		if (Math.abs(start.x - end.x) + Math.abs(start.y - end.y) > smallJog) continue;
		const smoother = [
			index + 3 < line.length ? movedLevel(line, index + 1, start, bodies) : null,
			index > 1 ? movedLevel(line, index - 1, end, bodies) : null,
		]
			.map((moved) => moved && simplify(moved))
			// Losing a bend every time is also what makes this come to an end.
			.find((moved) => moved && moved.length < line.length && !hasRetreat(moved));
		if (!smoother) continue;
		line = smoother;
		index = 0;
	}
	return line;
}

/** The line with one of its runs level with a point, or null when something is in the way. */
function movedLevel(
	line: readonly Point[],
	index: number,
	level: Point,
	bodies: readonly Box[],
): Point[] | null {
	const before = line[index - 1] as Point;
	const from = line[index] as Point;
	const to = line[index + 1] as Point;
	const after = line[index + 2] as Point;
	const isAcross = from.y === to.y;
	const movedFrom = isAcross ? { x: from.x, y: level.y } : { x: level.x, y: from.y };
	const movedTo = isAcross ? { x: to.x, y: level.y } : { x: level.x, y: to.y };
	const keepsHeading = (a: Point, b: Point, newA: Point, newB: Point): boolean => {
		const old = b.x - a.x + (b.y - a.y);
		const now = newB.x - newA.x + (newB.y - newA.y);
		return now === 0 || (old * now > 0 && Math.abs(now) >= Math.min(shortestRun, Math.abs(old)));
	};
	if (!keepsHeading(before, from, before, movedFrom)) return null;
	if (!keepsHeading(to, after, movedTo, after)) return null;
	const strip = stripAlong(movedFrom, movedTo, isAcross, adaptPad);
	if (bodies.some((body) => boxesOverlap(body, strip))) return null;
	const moved = [...line];
	moved[index] = movedFrom;
	moved[index + 1] = movedTo;
	return moved;
}

const cheapSides = 60;

/** A straight line between two ports that face each other, with nothing in between. */
function straightLine(
	sources: readonly Port[],
	targets: readonly Port[],
	bodies: readonly Box[],
	titles: readonly Box[],
): Connection | null {
	const isOnlyChoice = sources.length === 1 && targets.length === 1;
	const options: { source: Port; target: Port; cost: number }[] = [];
	for (const source of sources) {
		for (const target of targets) {
			const sideTotal = source.cost + target.cost;
			if (sideTotal > cheapSides && !isOnlyChoice) continue;
			if (!isFacing(source, target)) continue;
			const length =
				Math.abs(source.point.x - target.point.x) + Math.abs(source.point.y - target.point.y);
			options.push({ source, target, cost: sideTotal + length });
		}
	}
	options.sort((a, b) => a.cost - b.cost);
	let window: Box | null = null;
	for (const { source, target } of options) {
		const strip = stripBetween(source, target);
		// Better places that were not free count too, because they may become free.
		const seen = withWanted(inflateBox(strip, corridorPad), source, target);
		window = window ? unionBox(window, seen) : seen;
		const isInTheWay = (box: Box): boolean => boxesOverlap(box, strip);
		if (bodies.some(isInTheWay) || titles.some(isInTheWay)) continue;
		return { points: straightPoints(source, target), source, target, window, isClear: true };
	}
	return null;
}

function withWanted(strip: Box, source: Port, target: Port): Box {
	const isAcross = source.point.y === target.point.y;
	let box = strip;
	for (const { wanted } of [source, target]) {
		if (wanted === null) continue;
		box = isAcross
			? { ...box, top: Math.min(box.top, wanted), bottom: Math.max(box.bottom, wanted) }
			: { ...box, left: Math.min(box.left, wanted), right: Math.max(box.right, wanted) };
	}
	return box;
}

function isFacing(source: Port, target: Port): boolean {
	const deltaX = target.point.x - source.point.x;
	const deltaY = target.point.y - source.point.y;
	if (deltaX !== 0 && deltaY !== 0) return false;
	if (deltaX === 0 && deltaY === 0) return false;
	const heading = deltaX > 0 ? 0 : deltaX < 0 ? 2 : deltaY > 0 ? 1 : 3;
	return (
		(source.direction === null || source.direction === heading) &&
		(target.direction === null || target.direction === (heading ^ 2))
	);
}

/** The room a straight line takes up, without its two ends. */
function stripBetween(source: Port, target: Port): Box {
	return stripAlong(source.base, target.base, source.point.y === target.point.y, corridorPad);
}

function stripAlong(from: Point, to: Point, isAcross: boolean, pad: number): Box {
	const padX = isAcross ? -0.5 : pad;
	const padY = isAcross ? pad : -0.5;
	return {
		left: Math.min(from.x, to.x) - padX,
		right: Math.max(from.x, to.x) + padX,
		top: Math.min(from.y, to.y) - padY,
		bottom: Math.max(from.y, to.y) + padY,
	};
}
