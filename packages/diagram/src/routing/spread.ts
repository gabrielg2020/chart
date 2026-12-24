import type { Id, Point, Side } from '../model/schema.ts';
import { isHorizontal, outwardDirection } from './box.ts';
import {
	directionOf,
	isAcrossSide,
	type LineEnd,
	type LineEnds,
	sideSpan,
	slideRange,
} from './ends.ts';
import { compareHands, isLeftLower, type Leg, legsOf } from './handedness.ts';
import type { Solid } from './solids.ts';
import type { Range } from './titles.ts';

/** A line with its sides chosen, on its way to getting its exact place on each of them. */
export interface SpreadLine {
	id: Id;
	ends: LineEnds;
	sides: [Side | null, Side | null];
	/** The line as it would run if it were the only one. */
	points: readonly Point[];
	/** Goes point to point or curves, instead of running along right angles. */
	isDirect: boolean;
	/** Follows bends set by hand, which decide where it runs. */
	isPinned: boolean;
	/** Set here: how far along each side the line sits, as an offset. */
	offsets: [number, number];
	/** How far each end can move before the line crosses a title, in page coordinates. */
	limits: [Range | null, Range | null];
}

interface Slot {
	line: SpreadLine;
	which: 0 | 1;
	solid: Solid;
	side: Side;
	/** The line as seen from this end. */
	legs: Leg[];
	isFixed: boolean;
	/** Will not move any more, because it was set by hand or makes a line straight. */
	isSettled: boolean;
	/** Position along the side, in page coordinates. */
	at: number;
	limits: Range | null;
}

const smallestGap = 10;
/** A shorter step than this looks like a mistake, so the line goes straight, a little off the middle. */
const smallestStep = 14;
const loopReach = 26;

/**
 * Gives the lines on each side of each shape their own places: evenly spread, in the order they
 * turn away so that they do not cross, then moved a little where that makes a line straight.
 */
export function spreadLines(lines: readonly SpreadLine[]): void {
	const groups = new Map<string, Slot[]>();
	const slotsOf = new Map<SpreadLine, [Slot | null, Slot | null]>();
	for (const line of lines) {
		const reversed = [...line.points].reverse();
		const slots = ([0, 1] as const).map((which): Slot | null => {
			const { solid, offset } = line.ends[which] as LineEnd;
			const side = line.sides[which];
			if (!solid || !side) return null;
			const span = sideSpan(solid, side);
			const points = which === 0 ? line.points : reversed;
			const legs = line.isDirect ? slopeOf(points, line, which) : legsOf(points);
			const at = span.from + span.length * (offset ?? line.offsets[which]);
			const isFixed = offset !== null;
			const limits = line.limits[which];
			const slot = { line, which, solid, side, legs, isFixed, isSettled: isFixed, at, limits };
			const key = `${solid.id} ${side}`;
			const group = groups.get(key);
			if (group) group.push(slot);
			else groups.set(key, [slot]);
			return slot;
		});
		slotsOf.set(line, slots as [Slot | null, Slot | null]);
	}
	for (const group of groups.values()) {
		placeEvenly(group);
		keepOffTitles(group);
	}
	straighten(lines, slotsOf, groups);
	for (const group of groups.values()) {
		if (fillBetween(group)) keepOffTitles(group);
		for (const { line, which, solid, side, at } of group) {
			const span = sideSpan(solid, side);
			line.offsets[which] = Math.min(1, Math.max(0, (at - span.from) / span.length));
		}
	}
}

const slopeScale = 1_000;

/** Stands in for the legs of a slanting line, so that steeper lines count as turning off sooner. */
function slopeOf(points: readonly Point[], line: SpreadLine, which: 0 | 1): Leg[] {
	const start = points[0] as Point;
	const end = points.at(-1) as Point;
	const direction = directionOf(line.ends[which], line.sides[which] as Side);
	const isAcross = isHorizontal(direction);
	const ahead = Math.abs(isAcross ? end.x - start.x : end.y - start.y);
	const aside = isAcross ? end.y - start.y : end.x - start.x;
	if (Math.abs(aside) < 0.5) return [{ direction, length: slopeScale * slopeScale }];
	const turned = isAcross ? (aside > 0 ? 1 : 3) : aside > 0 ? 0 : 2;
	return [
		{ direction, length: (slopeScale * ahead) / Math.abs(aside) },
		{ direction: turned, length: slopeScale },
	];
}

function placeEvenly(group: Slot[]): void {
	const { solid, side } = group[0] as Slot;
	const span = sideSpan(solid, side);
	group.sort((a, b) => {
		const heading = a.legs[0]?.direction ?? outwardDirection(side);
		const order = isLeftLower(heading) ? 1 : -1;
		const hand = compareHands(a.legs, b.legs, 0) * order;
		if (hand !== 0) return hand;
		return Math.abs(a.at - b.at) > 0.5 ? a.at - b.at : tieOrder(a, b) * order;
	});
	const free = group.filter((slot) => !slot.isFixed);
	if (free.length === 0) return;
	const taken = group.flatMap((slot, index) =>
		slot.isFixed ? [{ index, offset: (slot.at - span.from) / span.length }] : [],
	);
	const places = evenPlaces(free.length, taken);
	free.forEach((slot, index) => {
		slot.at = span.from + span.length * (places[index] as number);
	});
	tuckInLoops(free, span);
	group.sort((a, b) => a.at - b.at);
}

/** Two lines with the same way to go keep the same side of each other at both ends. */
function tieOrder(a: Slot, b: Slot): number {
	const isFirstNode = a.line.ends[0].solid !== a.line.ends[1].solid && isFirstOf(a);
	const byId = a.line.id < b.line.id ? -1 : 1;
	return isFirstNode ? byId : -byId;
}

function isFirstOf(slot: Slot): boolean {
	const other = slot.line.ends[1 - slot.which] as LineEnd;
	return !other.solid || slot.solid.id < other.solid.id;
}

/**
 * Even offsets, leaving out the places nearest to lines whose place was set by hand. Of two that are
 * as near, the one that keeps the lines in order goes.
 */
function evenPlaces(count: number, taken: readonly { index: number; offset: number }[]): number[] {
	const total = count + taken.length;
	const places = Array.from({ length: total }, (_, index) => (index + 1) / (total + 1));
	for (const { index: own, offset } of [...taken].reverse()) {
		let nearest = Math.min(own, places.length - 1);
		places.forEach((place, index) => {
			const distance = Math.abs(place - offset);
			if (distance < Math.abs((places[nearest] as number) - offset) - 1e-9) nearest = index;
		});
		places.splice(nearest, 1);
	}
	return places;
}

function isLoop({ line }: Slot): boolean {
	return line.ends[0].solid === line.ends[1].solid;
}

/** A line from a shape to itself reads best close around the corner. */
function tuckInLoops(free: Slot[], span: { from: number; length: number }): void {
	const reach = Math.min(loopReach, span.length / (free.length + 1));
	free.forEach((slot, index) => {
		if (!isLoop(slot)) return;
		const spacing = Math.min(smallestGap, reach / 2);
		if (slot.side === 'right' || slot.side === 'left') {
			if (free.slice(0, index).every(isLoop)) slot.at = span.from + reach + index * spacing;
		} else if (free.slice(index + 1).every(isLoop)) {
			slot.at = span.from + span.length - reach - (free.length - 1 - index) * spacing;
		}
	});
}

/** Lines that could run straight are given the same position at both ends, if there is room. */
function straighten(
	lines: readonly SpreadLine[],
	slotsOf: ReadonlyMap<SpreadLine, [Slot | null, Slot | null]>,
	groups: ReadonlyMap<string, Slot[]>,
): void {
	const candidates = lines.filter(
		({ points, isPinned, sides: [a, b] }) =>
			points.length === 2 && !isPinned && (!a || !b || isAcrossSide(a) === isAcrossSide(b)),
	);
	const apart = (line: SpreadLine): number => {
		const [a, b] = slotsOf.get(line) as [Slot | null, Slot | null];
		return a && b ? Math.abs(a.at - b.at) : 0;
	};
	const ranked = candidates
		.map((line) => ({ line, distance: apart(line) }))
		.sort((a, b) => a.distance - b.distance || (a.line.id < b.line.id ? -1 : 1));
	for (const { line } of ranked) {
		const ends = slotsOf.get(line) as [Slot | null, Slot | null];
		const centred = ends.filter((slot) => slot && keepsToMiddle(slot, groups)).length;
		const slots = ends.map((slot, which) =>
			slot ? roomFor(slot, groups, smallestStep / centred) : freeRoom(line, which as 0 | 1),
		) as [Room, Room];
		const [a, b] = slots;
		const low = Math.max(a.from, b.from);
		const high = Math.min(a.to, b.to);
		if (low > high) continue;
		const middle = (a.at * a.weight + b.at * b.weight) / (a.weight + b.weight);
		const at = Math.round(Math.min(high, Math.max(low, middle)) * 100) / 100;
		for (const slot of ends) {
			if (!slot) continue;
			slot.at = at;
			slot.isSettled = true;
		}
	}
}

/** Spreads the other lines out again in the space left between those that have settled. */
function fillBetween(group: Slot[]): boolean {
	if (!group.some((slot) => slot.isSettled && !slot.isFixed)) return false;
	const { solid, side } = group[0] as Slot;
	const span = sideSpan(solid, side);
	let from = span.from;
	let waiting: Slot[] = [];
	const spreadUpTo = (to: number): void => {
		waiting.forEach((slot, index) => {
			slot.at = from + ((to - from) * (index + 1)) / (waiting.length + 1);
		});
		waiting = [];
		from = to;
	};
	for (const slot of group) {
		if (slot.isSettled) spreadUpTo(slot.at);
		else if (!isLoop(slot)) waiting.push(slot);
	}
	spreadUpTo(span.from + span.length);
	return true;
}

/** Moves lines beside titles that they would cross, keeping their order and some space between. */
function keepOffTitles(group: Slot[]): void {
	if (!group.some(({ limits }) => limits)) return;
	const { solid, side } = group[0] as Slot;
	const range = slideRange(solid, side, group.length > 1);
	const gap = gapIn(group);
	for (const slot of group) {
		const { limits, isSettled, at } = slot;
		if (limits && !isSettled) slot.at = Math.min(limits.to, Math.max(limits.from, at));
	}
	group.forEach((slot, index) => {
		const before = group[index - 1];
		if (before && !slot.isSettled) slot.at = Math.max(slot.at, before.at + gap);
	});
	for (let index = group.length - 1; index >= 0; index--) {
		const slot = group[index] as Slot;
		if (slot.isSettled) continue;
		const after = group[index + 1];
		slot.at = Math.min(
			slot.at,
			after ? after.at - gap : Math.max(range.to, slot.limits?.from ?? 0),
		);
	}
}

function gapIn(group: readonly Slot[]): number {
	const { solid, side } = group[0] as Slot;
	return Math.min(smallestGap, (sideSpan(solid, side).length / (group.length + 1)) * 0.8);
}

interface Room {
	from: number;
	to: number;
	at: number;
	weight: number;
}

function groupOf({ solid, side }: Slot, groups: ReadonlyMap<string, Slot[]>): Slot[] {
	return groups.get(`${solid.id} ${side}`) as Slot[];
}

/** A line with a side to itself belongs in the middle of it, except on a container. */
function keepsToMiddle(slot: Slot, groups: ReadonlyMap<string, Slot[]>): boolean {
	return !slot.isFixed && !slot.solid.isContainer && groupOf(slot, groups).length === 1;
}

/** How far a line can move along its side while leaving enough space for the others there. */
function roomFor(slot: Slot, groups: ReadonlyMap<string, Slot[]>, offMiddle: number): Room {
	const { solid, side, at, isFixed, limits } = slot;
	if (isFixed) return { from: at, to: at, at, weight: 1 };
	const group = groupOf(slot, groups);
	const span = sideSpan(solid, side);
	const range = slideRange(solid, side, group.length > 1);
	const gap = gapIn(group);
	const index = group.indexOf(slot);
	let before = index - 1;
	while (before >= 0 && !(group[before] as Slot).isSettled) before--;
	let after = index + 1;
	while (after < group.length && !(group[after] as Slot).isSettled) after++;
	const low = (group[before]?.at ?? span.from) + gap * (index - before);
	const high = (group[after]?.at ?? span.from + span.length) - gap * (after - index);
	const middle = span.from + span.length / 2;
	const isInward = slot.line.ends[slot.which].isInward;
	const isAlone = group.length === 1;
	if (keepsToMiddle(slot, groups)) {
		range.from = Math.max(range.from, middle - offMiddle);
		range.to = Math.min(range.to, middle + offMiddle);
	}
	return {
		from: Math.max(range.from, low, limits?.from ?? low),
		to: Math.min(range.to, high, limits?.to ?? high),
		at: isAlone ? middle : at,
		weight: isInward ? 1e-9 : (isAlone ? 1 : 1e-3) / span.length ** 2,
	};
}

function freeRoom(line: SpreadLine, which: 0 | 1): Room {
	const { centre } = line.ends[which];
	const otherSide = line.sides[1 - which];
	const at = otherSide === 'left' || otherSide === 'right' ? centre.y : centre.x;
	return { from: at, to: at, at, weight: 1 };
}
