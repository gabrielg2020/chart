import type { Id, Point } from '../model/schema.ts';
import { type Box, roundCoordinate } from './box.ts';
import { channelAround, TightMargin } from './channel.ts';
import { type Effort, workDone } from './effort.ts';
import { compareHands, isLeftLower, type Leg, legsOf } from './handedness.ts';
import { pointsFrom } from './joins.ts';
import { type Range, rangeBesideTitles } from './titles.ts';

/** Space between lines that share a corridor. */
const lineGap = 12;
const leastGap = 5;

const touching = 3;
const smallestRun = 6;
const portMobility = 0.2;
const solverRounds = 60;
const mostMerges = 5;
/** In a group larger than this, runs keep the order they are in and only look at those nearby. */
const mostCompared = 250;

/** Lets an end of a line move along its side. */
export interface Slide {
	/** Whether the line leaves this side going up or down. */
	isUpright: boolean;
	from: number;
	to: number;
	place: (along: number) => Point;
	/** The shape itself, which its own line may touch. */
	own: readonly Box[];
}

export interface SpacedLine {
	id: Id;
	/** Right-angled. Replaced when the line moves. */
	points: Point[];
	/** Null when that end has to stay where it is. */
	slides: [Slide | null, Slide | null];
	/** How far the line must run straight from each end. */
	stubs: [number, number];
	bodies: readonly Box[];
	titles: readonly Box[];
	/** Follows bends set by hand, so other lines make way for it instead. */
	isPinned: boolean;
	/** Names of the places where it shares its end with other lines, for its source and target. */
	joins: [string | null, string | null];
}

/** A straight part of a line, seen as something that can move sideways. */
interface Run {
	line: SpacedLine;
	index: number;
	at: number;
	from: number;
	to: number;
	low: number;
	high: number;
	/** How far it can go if it may cross titles, when that is further. */
	overTitles: Range | null;
	/** 0 stays put, 1 moves freely. */
	mobility: number;
	hasLimits: boolean;
	/** Where it ends up. */
	placed: number;
	/** The rest of the line from here towards its lower and its higher end, once it is needed. */
	legs: [Leg[] | null, Leg[] | null];
	/** Runs of joined lines that are drawn as one with this, and move along with it. */
	joined: Run[];
}

interface Ordered {
	run: Run;
	/** Runs beside this one that have to stay on its lower side. */
	after: Run[];
}

interface Pair {
	higher: Run;
	lower: Run;
}

/** Moves lines that would be drawn on top of each other apart. */
export function spaceOutLines(lines: readonly SpacedLine[], effort: Effort): void {
	for (const isUpright of [true, false, true, false]) spaceOutRuns(lines, isUpright, effort);
}

function spaceOutRuns(lines: readonly SpacedLine[], isUpright: boolean, effort: Effort): void {
	const runs = collectRuns(lines, isUpright);
	const clusters = new Map<Run, Run[]>();
	for (let round = 0; round < mostMerges; round++) {
		const grown = mergeClusters(runs, clusters, round === 0 ? lineGap - 0.05 : lineGap - 0.5);
		if (grown.size === 0) break;
		for (const cluster of grown) {
			for (const run of cluster) if (!run.hasLimits) setLimits(run, isUpright);
			if (cluster.every((run) => run.mobility === 0)) continue;
			for (const run of cluster) run.placed = run.at;
			settle(orderRuns(cluster, isUpright, effort), effort);
		}
	}
	for (const run of runs) {
		if (run.placed === run.at) continue;
		for (const { line, index } of [run, ...run.joined]) {
			moveRun(line, index, run.placed, isUpright);
		}
	}
}

function collectRuns(lines: readonly SpacedLine[], isUpright: boolean): Run[] {
	const runs: Run[] = [];
	for (const line of lines) {
		const { points } = line;
		for (let index = 0; index + 1 < points.length; index++) {
			const a = points[index] as Point;
			const b = points[index + 1] as Point;
			if ((a.x === b.x) !== isUpright || (a.x === b.x && a.y === b.y)) continue;
			const at = isUpright ? a.x : a.y;
			const from = isUpright ? Math.min(a.y, b.y) : Math.min(a.x, b.x);
			const to = isUpright ? Math.max(a.y, b.y) : Math.max(a.x, b.x);
			runs.push({
				line,
				index,
				at,
				from,
				to,
				low: at,
				high: at,
				overTitles: null,
				mobility: 0,
				hasLimits: false,
				placed: at,
				legs: [null, null],
				joined: [],
			});
		}
	}
	return withJoinedRuns(runs);
}

/**
 * Lines from one shared place are one line for as long as they have come the same way, including
 * where they turn off to different sides.
 */
function withJoinedRuns(runs: Run[]): Run[] {
	const leaders = new Map<string, Run>();
	const leaderOf = new Map<Run, Run>();
	const find = (run: Run): Run => {
		let leader = run;
		while (leaderOf.has(leader)) leader = leaderOf.get(leader) as Run;
		return leader;
	};
	for (const run of runs) {
		for (const which of [0, 1] as const) {
			const join = run.line.joins[which];
			if (join === null) continue;
			const { points } = run.line;
			const steps = which === 0 ? run.index : points.length - 2 - run.index;
			const way = pointsFrom(points, which).slice(0, steps + 1);
			const key = `${join} ${way.map(({ x, y }) => `${x},${y}`).join(' ')}`;
			const leader = find(leaders.get(key) ?? run);
			const own = find(run);
			if (leader !== own) leaderOf.set(own, leader);
			leaders.set(key, leader);
		}
	}
	if (leaderOf.size === 0) return runs;
	for (const run of leaderOf.keys()) {
		const leader = find(run);
		leader.joined.push(run);
		leader.from = Math.min(leader.from, run.from);
		leader.to = Math.max(leader.to, run.to);
	}
	return runs.filter((run) => !leaderOf.has(run));
}

function sharesLine(a: Run, b: Run): boolean {
	if (a.line === b.line) return true;
	if (a.joined.length === 0 && b.joined.length === 0) return false;
	const lines = new Set([a, ...a.joined].map(({ line }) => line));
	return [b, ...b.joined].some(({ line }) => lines.has(line));
}

function isSideBySide(a: Run, b: Run): boolean {
	return a.from < b.to + touching && b.from < a.to + touching;
}

/**
 * Joins runs that are too close together into groups that are placed as one. Making room in a
 * group can bring it up against the next one, so this is repeated until nothing touches. Returns
 * the groups that changed.
 */
function mergeClusters(
	runs: Run[],
	clusterOf: Map<Run, Run[]>,
	smallestGap: number,
): ReadonlySet<Run[]> {
	runs.sort(byPlace);
	const changed = new Set<Run[]>();
	for (let first = 0; first < runs.length; first++) {
		const a = runs[first] as Run;
		for (let second = first + 1; second < runs.length; second++) {
			const b = runs[second] as Run;
			if (b.placed - a.placed >= smallestGap) break;
			if (!isSideBySide(a, b) || sharesLine(a, b)) continue;
			const clusterA = clusterOf.get(a) ?? [a];
			const clusterB = clusterOf.get(b) ?? [b];
			if (clusterA === clusterB) continue;
			const [large, small] =
				clusterA.length >= clusterB.length ? [clusterA, clusterB] : [clusterB, clusterA];
			if (large.length === 1) clusterOf.set(large[0] as Run, large);
			for (const run of small) {
				large.push(run);
				clusterOf.set(run, large);
			}
			changed.delete(small);
			changed.add(large);
		}
	}
	return changed;
}

function byPlace(a: Run, b: Run): number {
	return (
		a.placed - b.placed ||
		a.from - b.from ||
		(a.line.id === b.line.id ? a.index - b.index : a.line.id < b.line.id ? -1 : 1)
	);
}

/** Works out how far a run can move, which is only as far as every line drawn along it can. */
function setLimits(run: Run, isUpright: boolean): void {
	setOwnLimits(run, isUpright);
	for (const other of run.joined) {
		setOwnLimits(other, isUpright);
		run.low = Math.max(run.low, other.low);
		run.high = Math.min(run.high, other.high);
		run.mobility = Math.min(run.mobility, other.mobility);
		const { overTitles } = other;
		if (run.overTitles || overTitles) {
			const own = run.overTitles ?? { from: run.low, to: run.high };
			const its = overTitles ?? { from: other.low, to: other.high };
			run.overTitles = { from: Math.max(own.from, its.from), to: Math.min(own.to, its.to) };
		}
	}
}

/** Works out how far a run can move without hitting a shape or upsetting its neighbours. */
function setOwnLimits(run: Run, isUpright: boolean): void {
	const { line, index, at } = run;
	run.hasLimits = true;
	if (line.isPinned) return;
	const { points } = line;
	const isFirst = index === 0;
	const isLast = index === points.length - 2;
	// Moving a run slants the next one unless they meet at a right angle.
	if (!isFirst && isParallel(points[index - 1] as Point, points[index] as Point, isUpright)) return;
	if (!isLast && isParallel(points[index + 1] as Point, points[index + 2] as Point, isUpright)) {
		return;
	}
	let low = Number.NEGATIVE_INFINITY;
	let high = Number.POSITIVE_INFINITY;
	if (isFirst || isLast) {
		for (const slide of [isFirst ? line.slides[0] : null, isLast ? line.slides[1] : null]) {
			if (!slide) continue;
			if (slide.isUpright !== isUpright) return;
			low = Math.max(low, slide.from);
			high = Math.min(high, slide.to);
		}
		if ((isFirst && !line.slides[0]) || (isLast && !line.slides[1])) return;
	}
	const own = [
		...(isFirst ? (line.slides[0]?.own ?? []) : []),
		...(isLast ? (line.slides[1]?.own ?? []) : []),
	];
	const bodies = own.length === 0 ? line.bodies : line.bodies.filter((body) => !own.includes(body));
	const channel = channelAround(at, run.from, run.to, isUpright, bodies);
	if (channel.isInsideShape) return;
	low = Math.max(low, Math.min(at, channel.low + TightMargin));
	high = Math.min(high, Math.max(at, channel.high - TightMargin));
	for (const [neighbour, end] of [
		[points[index - 1], index - 1],
		[points[index + 2], index + 2],
	] as const) {
		if (!neighbour) continue;
		const other = isUpright ? neighbour.x : neighbour.y;
		const isPort = end === 0 || end === points.length - 1;
		const wanted = isPort ? line.stubs[end === 0 ? 0 : 1] : smallestRun;
		const room = Math.min(wanted, Math.abs(at - other));
		if (at > other) low = Math.max(low, other + room);
		else high = Math.min(high, other - room);
	}
	if (low > at || high < at) return;
	run.low = low;
	run.high = high;
	const beside = rangeBesideTitles(points[index] as Point, points[index + 1] as Point, line.titles);
	if (beside && (beside.from > low || beside.to < high)) {
		run.overTitles = { from: low, to: high };
		run.low = Math.max(low, beside.from);
		run.high = Math.min(high, beside.to);
	}
	run.mobility = isFirst || isLast ? portMobility : 1;
}

function isParallel(from: Point, to: Point, isUpright: boolean): boolean {
	return isUpright ? from.x === to.x && from.y !== to.y : from.y === to.y && from.x !== to.x;
}

/** Puts runs in the order, from low to high, that makes the lines cross least. */
function orderRuns(cluster: readonly Run[], isUpright: boolean, { neighbours }: Effort): Ordered[] {
	const sorted = [...cluster].sort(byPlace);
	const isLarge = sorted.length > mostCompared;
	const runs = isLarge ? sorted : withFewestCrossings(sorted, isUpright);
	const reach = isLarge ? neighbours : mostCompared;
	return runs.map((run, index) => ({
		run,
		after: runs
			.slice(Math.max(0, index - reach), index)
			.filter((other) => isSideBySide(other, run)),
	}));
}

function withFewestCrossings(sorted: readonly Run[], isUpright: boolean): Run[] {
	const waiting = [...sorted];
	/** Runs that belong on the higher side of each one, and how many on its lower side are left. */
	const above = new Map<Run, Run[]>(waiting.map((run) => [run, []]));
	const open = new Map<Run, number>(waiting.map((run) => [run, 0]));
	for (let first = 0; first < waiting.length; first++) {
		for (let second = first + 1; second < waiting.length; second++) {
			const a = waiting[first] as Run;
			const b = waiting[second] as Run;
			if (!isSideBySide(a, b)) continue;
			const [low, high] = compareRuns(a, b, isUpright) <= 0 ? [a, b] : [b, a];
			above.get(low)?.push(high);
			open.set(high, (open.get(high) as number) + 1);
		}
	}
	const ordered: Run[] = [];
	while (waiting.length > 0) {
		let pick = 0;
		let fewest = Number.POSITIVE_INFINITY;
		waiting.forEach((run, index) => {
			const count = open.get(run) as number;
			if (count >= fewest) return;
			fewest = count;
			pick = index;
		});
		const [run] = waiting.splice(pick, 1) as [Run];
		ordered.push(run);
		for (const other of above.get(run) as Run[]) open.set(other, (open.get(other) as number) - 1);
	}
	return ordered;
}

/** Below zero when the first run belongs on the lower side: further left, or further up. */
function compareRuns(a: Run, b: Run, isUpright: boolean): number {
	const towardsLow = compareHands(
		legsFrom(a, true, isUpright),
		legsFrom(b, true, isUpright),
		lineGap,
	);
	const towardsHigh = compareHands(
		legsFrom(a, false, isUpright),
		legsFrom(b, false, isUpright),
		lineGap,
	);
	const lowHeading = isUpright ? 3 : 2;
	const highHeading = isUpright ? 1 : 0;
	const votes =
		towardsLow * (isLeftLower(lowHeading) ? 1 : -1) +
		towardsHigh * (isLeftLower(highHeading) ? 1 : -1);
	if (votes !== 0) return votes;
	if (Math.abs(a.at - b.at) > 0.01) return a.at - b.at;
	return a.line.id < b.line.id ? -1 : 1;
}

/** The rest of a line, seen from a shared starting level and going towards one end of the run. */
function legsFrom(run: Run, isTowardsLow: boolean, isUpright: boolean): Leg[] {
	const which = isTowardsLow ? 0 : 1;
	const legs = run.legs[which] ?? traceLegs(run, isTowardsLow, isUpright);
	run.legs[which] = legs;
	return legs;
}

function traceLegs(run: Run, isTowardsLow: boolean, isUpright: boolean): Leg[] {
	const { points } = run.line;
	const start = points[run.index] as Point;
	const end = points[run.index + 1] as Point;
	const goesUp = isUpright ? end.y > start.y : end.x > start.x;
	const isAlongLine = goesUp !== isTowardsLow;
	const rest = isAlongLine ? points.slice(run.index + 1) : points.slice(0, run.index + 1).reverse();
	const corner = rest[0] as Point;
	const farAway = isTowardsLow ? 1e7 : -1e7;
	const level = isUpright ? { x: corner.x, y: farAway } : { x: farAway, y: corner.y };
	return legsOf([level, ...rest]);
}

/**
 * Pushes runs apart until each has its gap, moving each as little as possible. Where there is not
 * enough room for that, gentler pushes leave them sharing the room evenly. Lines only go over a
 * title when they would nearly touch beside it.
 */
function settle(ordered: readonly Ordered[], { pushes }: Effort): void {
	const spread = (): readonly Pair[] => {
		const pairs = pairsOf(ordered);
		const rounds = Math.min(solverRounds, Math.ceil(pushes / pairs.length));
		if (!pushApart(pairs, 1, rounds)) pushApart(pairs, 0.4, rounds);
		return pairs;
	};
	if (isCrowded(spread()) && freeFromTitles(ordered)) spread();
	for (const { run } of ordered) run.placed = roundCoordinate(run.placed);
}

/** Runs that cannot get into the order they should be in keep apart in the order they can be in. */
function pairsOf(ordered: readonly Ordered[]): Pair[] {
	return ordered.flatMap(({ run, after }) =>
		after.map((other) =>
			run.high < other.low ? { higher: other, lower: run } : { higher: run, lower: other },
		),
	);
}

function isCrowded(pairs: readonly Pair[]): boolean {
	return pairs.some(
		({ higher, lower }) => higher.placed - lower.placed < leastGap && !sharesLine(higher, lower),
	);
}

/** Returns whether that gives any run more room. */
function freeFromTitles(ordered: readonly Ordered[]): boolean {
	const held = ordered.filter(({ run }) => run.overTitles);
	for (const { run } of held) {
		const { from, to } = run.overTitles as Range;
		run.low = from;
		run.high = to;
		run.overTitles = null;
	}
	if (held.length > 0) for (const { run } of ordered) run.placed = run.at;
	return held.length > 0;
}

/** Returns whether every run got its gap. */
function pushApart(pairs: readonly Pair[], strength: number, rounds: number): boolean {
	for (let round = 0; round < rounds; round++) {
		let worst = 0;
		workDone.steps += pairs.length;
		for (const { higher, lower } of pairs) {
			const missing = lineGap - (higher.placed - lower.placed);
			if (missing <= 0.01) continue;
			const mobility = higher.mobility + lower.mobility;
			if (mobility === 0) continue;
			worst = Math.max(worst, missing);
			const push = missing * strength;
			const share = (push * higher.mobility) / mobility;
			higher.placed = Math.min(higher.high, higher.placed + share);
			lower.placed = Math.max(lower.low, lower.placed - (push - share));
		}
		if (worst <= 0.05) return true;
	}
	return false;
}

function moveRun(line: SpacedLine, index: number, placed: number, isUpright: boolean): void {
	const points = [...line.points];
	const last = points.length - 1;
	for (const at of [index, index + 1]) {
		const point = points[at] as Point;
		points[at] = isUpright ? { x: placed, y: point.y } : { x: point.x, y: placed };
	}
	if (index === 0 && line.slides[0]) points[0] = line.slides[0].place(placed);
	if (index + 1 === last && line.slides[1]) points[last] = line.slides[1].place(placed);
	line.points = points;
}
