import { edgeTextSize } from '../geometry/edgeText.ts';
import type { ChartEdge, Id, Point } from '../model/schema.ts';
import { type Box, boxesOverlap, inflateBox, unionBox } from './box.ts';
import { type Effort, workDone } from './effort.ts';
import { pointAtShare } from './path.ts';
import { distanceBetween } from './polyline.ts';
import type { Solid } from './solids.ts';

export interface LabelledLine {
	edge: ChartEdge;
	/** The line as straight steps, even when it is drawn as a curve. */
	trace: readonly Point[];
	/** Parts of each end that a marker covers. */
	markers: [number, number];
	/** Whether it shares its start, and its end, with other lines. */
	isJoined: [boolean, boolean];
}

/** Something that text should not cover, and how bad it is when it does. */
interface Obstacle {
	box: Box;
	cost: number;
	/** The line this is a part of. */
	id: Id | null;
}

interface Size {
	width: number;
	height: number;
}

/** A part of a run where text would cover something. */
interface Stretch {
	from: number;
	to: number;
	cost: number;
}

interface Place {
	point: Point;
	cost: number;
}

/** Space around the letters. Text is much wider than high, so it needs less above and below. */
const padX = 4;
const padY = 2;
/** Line that should still show on both sides of the text. */
const visibleLine = 9;
/** How far text keeps from the things beside it when there is room to spare. */
const roomyGap = 12;
const curveShares = Array.from({ length: 21 }, (_, index) => 0.1 + index * 0.04);
/** Covering anything costs more than every reason to prefer one free place to another. */
const costs = {
	shape: 1_500,
	label: 1_200,
	title: 700,
	otherLine: 350,
	border: 350,
	ownLine: 60,
	upright: 30,
	cramped: 70,
	mostCramped: 190,
	hiddenLine: 5,
	fromMiddle: 0.15,
	mostFromMiddle: 90,
	longRun: 80,
	ownPart: 150,
};

/** Finds a clear place for the text of every line. Lines without text get the middle of a run. */
export function placeLabels(
	lines: readonly LabelledLine[],
	solids: readonly Solid[],
	effort: Effort,
): Map<Id, Point> {
	const places = new Map<Id, Point>();
	const obstacles = [
		...solids.flatMap(obstaclesOf),
		...lines.flatMap(({ edge, trace }) => runsOf(edge.id, trace)),
	];
	const labels = new Map<Id, Box>();
	const waiting: { line: LabelledLine; size: Size }[] = [];
	for (const line of lines) {
		const { edge, trace } = line;
		const size = edgeTextSize(edge);
		const hasText = size.width > 0;
		if (edge.labelPosition !== null) {
			const place = pointAtShare(trace, edge.labelPosition);
			places.set(edge.id, place);
			if (hasText) labels.set(edge.id, boxAround(place, size));
		} else if (hasText) waiting.push({ line, size });
		else places.set(edge.id, middleOfLongestRun(trace));
	}
	const put = ({ line, size }: { line: LabelledLine; size: Size }): void => {
		const place = findPlace(line, size, obstacles, labels, effort);
		places.set(line.edge.id, place);
		labels.set(line.edge.id, boxAround(place, size));
	};
	for (const entry of waiting) put(entry);
	// The first texts did not know about the later ones, so those that ended up under one try again.
	for (const entry of waiting) {
		const { id } = entry.line.edge;
		const own = labels.get(id) as Box;
		if ([...labels].some(([other, box]) => other !== id && boxesOverlap(box, own))) put(entry);
	}
	return places;
}

function boxAround(centre: Point, { width, height }: Size): Box {
	return {
		left: centre.x - width / 2 - padX,
		right: centre.x + width / 2 + padX,
		top: centre.y - height / 2 - padY,
		bottom: centre.y + height / 2 + padY,
	};
}

function obstaclesOf({ bodies, title, isContainer, rect }: Solid): Obstacle[] {
	const found = bodies.map((box): Obstacle => ({ box, cost: costs.shape, id: null }));
	if (title) found.push({ box: title, cost: costs.title, id: null });
	if (isContainer) {
		for (const box of [
			{ ...rect, right: rect.left },
			{ ...rect, left: rect.right },
			{ ...rect, bottom: rect.top },
			{ ...rect, top: rect.bottom },
		]) {
			found.push({ box: inflateBox(box, 1), cost: costs.border, id: null });
		}
	}
	return found;
}

function runsOf(id: Id, trace: readonly Point[]): Obstacle[] {
	return trace.slice(1).map((to, index) => {
		const from = trace[index] as Point;
		const box = {
			left: Math.min(from.x, to.x),
			right: Math.max(from.x, to.x),
			top: Math.min(from.y, to.y),
			bottom: Math.max(from.y, to.y),
		};
		return { box: inflateBox(box, 0.5), cost: costs.otherLine, id };
	});
}

function longestRun(trace: readonly Point[]): number {
	let longest = 0;
	let best = -1;
	for (let index = 0; index + 1 < trace.length; index++) {
		const length = distanceBetween(trace[index] as Point, trace[index + 1] as Point);
		if (length > best + 0.5) {
			best = length;
			longest = index;
		}
	}
	return longest;
}

const curveLength = 12;

function middleOfLongestRun(trace: readonly Point[]): Point {
	if (trace.length > curveLength) return pointAtShare(trace, 0.5);
	const index = longestRun(trace);
	return pointAtShare(trace.slice(index, index + 2), 0.5);
}

/** The clearest place along the whole line, and the one nearest the middle of a run among equals. */
function findPlace(
	line: LabelledLine,
	size: Size,
	obstacles: readonly Obstacle[],
	labels: ReadonlyMap<Id, Box>,
	effort: Effort,
): Point {
	const { edge, trace } = line;
	const reach = trace
		.map((point) => boxAround(point, size))
		.reduce((area, box) => unionBox(area, box));
	const near: Obstacle[] = [];
	for (const obstacle of obstacles) {
		if (!boxesOverlap(obstacle.box, reach)) continue;
		near.push(obstacle);
		if (near.length > effort.obstacles) return middleOfLongestRun(trace);
	}
	for (const [id, box] of labels) {
		if (id !== edge.id && boxesOverlap(box, reach)) near.push({ box, cost: costs.label, id: null });
	}
	workDone.steps += near.length * trace.length;
	let best: Place = { point: trace[0] as Point, cost: Number.POSITIVE_INFINITY };
	const consider = (place: Place | null): void => {
		if (place && place.cost < best.cost - 1e-6) best = place;
	};
	if (trace.length > curveLength) {
		const others = near.filter(({ id }) => id !== edge.id);
		for (const share of curveShares) consider(placeOnCurve(trace, share, size, others));
	} else {
		const runs = runsOf(edge.id, trace);
		const others = near.filter(({ id }) => id !== edge.id);
		runs.forEach((_, index) => {
			const own = runs.filter((_run, other) => other !== index);
			const around = [...others, ...own.map((run) => ({ ...run, cost: costs.ownLine }))];
			const place = placeOnRun(line, index, size, around);
			if (place && !place.isTight && isOwnPart(line, index)) place.cost -= costs.ownPart;
			consider(place);
		});
	}
	return best.point;
}

/** The part of a joined line beside the other shape belongs to that line alone. */
function isOwnPart({ trace, isJoined }: LabelledLine, index: number): boolean {
	if (isJoined[0]) return !isJoined[1] && index === trace.length - 2;
	return isJoined[1] && index === 0;
}

function placeOnCurve(
	trace: readonly Point[],
	share: number,
	size: Size,
	obstacles: readonly Obstacle[],
): Place {
	const point = pointAtShare(trace, share);
	const text = boxAround(point, size);
	let cost = Math.abs(share - 0.5) * 100;
	const touched = new Set<Id>();
	for (const { box, cost: extra, id } of obstacles) {
		if (!boxesOverlap(box, text) || (id !== null && touched.has(id))) continue;
		if (id !== null) touched.add(id);
		cost += extra;
	}
	return { point, cost };
}

/**
 * The best place on one straight run. What the text covers only changes where it starts or stops
 * touching something, so one place in each stretch between those is all there is to try.
 */
function placeOnRun(
	{ trace, markers }: LabelledLine,
	index: number,
	size: Size,
	obstacles: readonly Obstacle[],
): (Place & { isTight: boolean }) | null {
	const from = trace[index] as Point;
	const to = trace[index + 1] as Point;
	const full = distanceBetween(from, to);
	if (full < 1) return null;
	const direction = { x: (to.x - from.x) / full, y: (to.y - from.y) / full };
	const acrossness = Math.abs(direction.x);
	const half = (acrossness * size.width + (1 - acrossness) * size.height) / 2;
	const start = index === 0 ? Math.min(markers[0], full / 3) : 0;
	const end = full - (index + 2 === trace.length ? Math.min(markers[1], full / 3) : 0);
	const middle = (start + end) / 2;
	const spare = end - start - half * 2;
	const isTight = spare < 0;
	const low = isTight ? middle : start + half;
	const high = isTight ? middle : end - half;
	const covered: Stretch[] = [];
	const cuts = [low, high];
	for (const { box, cost } of obstacles) {
		const stretch = stretchOver(from, direction, low, high, box, size);
		if (!stretch) continue;
		covered.push({ ...stretch, cost });
		for (const at of [stretch.from, stretch.to]) if (at > low && at < high) cuts.push(at);
	}
	cuts.sort((a, b) => a - b);
	const base =
		(1 - acrossness) * costs.upright +
		(isTight
			? Math.min(costs.mostCramped, costs.cramped - spare)
			: -Math.min(costs.longRun, spare * 0.25));
	let best: { at: number; cost: number } | null = null;
	const costFrom = coverCosts(covered);
	for (let cut = 0; cut + 1 < cuts.length; cut++) {
		const first = cuts[cut] as number;
		const last = cuts[cut + 1] as number;
		const coverCost = costFrom(first);
		if (last - first < 0.1 && !(low === high)) continue;
		const gap = Math.min(roomyGap, (last - first) / 2);
		const at = Math.min(last - gap, Math.max(first + gap, middle));
		const showing = Math.min(at - low, high - at);
		let cost = base + Math.min(costs.mostFromMiddle, Math.abs(at - middle) * costs.fromMiddle);
		if (!isTight) cost += Math.max(0, visibleLine - showing) * costs.hiddenLine;
		cost += coverCost;
		if (!best || cost < best.cost - 1e-6) best = { at, cost };
	}
	if (!best) return null;
	const { at, cost } = best;
	return { point: { x: from.x + direction.x * at, y: from.y + direction.y * at }, cost, isTight };
}

/** Adds up what lies just past each place on a run, for places that are asked for in order. */
function coverCosts(covered: readonly Stretch[]): (place: number) => number {
	const starts = [...covered].sort((a, b) => a.from - b.from);
	const ends = [...covered].sort((a, b) => a.to - b.to);
	let started = 0;
	let ended = 0;
	let cost = 0;
	return (place) => {
		for (; started < starts.length; started++) {
			const next = starts[started] as Stretch;
			if (next.from > place) break;
			cost += next.cost;
		}
		for (; ended < ends.length; ended++) {
			const next = ends[ended] as Stretch;
			if (next.to > place) break;
			cost -= next.cost;
		}
		return cost;
	};
}

/** The part of a run where text centred on it would touch a box, or null when it never does. */
function stretchOver(
	from: Point,
	direction: Point,
	low: number,
	high: number,
	box: Box,
	size: Size,
): { from: number; to: number } | null {
	let first = low - 1;
	let last = high + 1;
	const reachX = size.width / 2 + padX;
	const reachY = size.height / 2 + padY;
	for (const [start, step, near, far] of [
		[from.x, direction.x, box.left - reachX, box.right + reachX],
		[from.y, direction.y, box.top - reachY, box.bottom + reachY],
	] as const) {
		if (Math.abs(step) < 1e-9) {
			if (start <= near || start >= far) return null;
			continue;
		}
		const a = (near - start) / step;
		const b = (far - start) / step;
		first = Math.max(first, Math.min(a, b));
		last = Math.min(last, Math.max(a, b));
	}
	return first < last ? { from: first, to: last } : null;
}
