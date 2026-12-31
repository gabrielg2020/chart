import type { Id, Point } from '@chart/diagram';
import type { FlowPlan, FlowSide, PlannedLink, Spot } from './flowPlan.ts';

/** How far a shape reaches either way from the middle of its picture, along and across the flow. */
export interface Extent {
	along: readonly [number, number];
	across: readonly [number, number];
}

export interface PlaceOptions {
	extents: ReadonlyMap<Id, Extent>;
	/** Room between two steps, and between shapes beside each other. */
	gaps: { steps: number; lanes: number; line: number };
	/** Room for the text on a line, along and across the flow. Zero without text. */
	textOf: (link: PlannedLink) => { along: number; across: number };
	/** Extra room between two shapes, such as for the frames between them. */
	between?: (a: Id, b: Id) => { along: number; across: number };
	/** Rows go all the way through frames. Elsewhere only shapes near each other need room. */
	hasFrames: boolean;
}

interface Need {
	from: number;
	to: number;
	room: number;
}

/** Turns steps and lanes into units: the middle of each picture, as `x` along and `y` across. */
export function placeSpots({ spots, links }: FlowPlan, options: PlaceOptions): Map<Id, Point> {
	const { extents, gaps, textOf, between, hasFrames } = options;
	const along: Need[] = [];
	const across: Need[] = [];
	const need = (list: Need[], axis: keyof Spot, a: Id, b: Id, gap: number): void => {
		const [first, last] = spotOf(a)[axis] <= spotOf(b)[axis] ? [a, b] : [b, a];
		const room = extentOf(first)[axis][1] + extentOf(last)[axis][0] + gap;
		list.push({ from: spotOf(first)[axis], to: spotOf(last)[axis], room });
	};
	const spotOf = (id: Id): Spot => spots.get(id) as Spot;
	const extentOf = (id: Id): Extent => extents.get(id) as Extent;

	const ids = [...spots.keys()];
	for (const [index, a] of ids.entries()) {
		for (const b of ids.slice(index + 1)) {
			const extra = between?.(a, b) ?? { along: 0, across: 0 };
			const [one, other] = [spotOf(a), spotOf(b)];
			if (Math.abs(one.along - other.along) >= 1)
				need(along, 'along', a, b, gaps.steps + extra.along);
			const isNear = hasFrames || Math.abs(one.along - other.along) < 1;
			if (isNear && Math.abs(one.across - other.across) >= 1) {
				need(across, 'across', a, b, gaps.lanes + extra.across);
			}
		}
	}
	for (const link of links) {
		const text = textOf(link);
		const [from, to] = [spotOf(link.from), spotOf(link.to)];
		const isShared = link.leaves.isShared || link.arrives.isShared;
		const trunk = isShared ? gaps.line : 0;
		if (from.along !== to.along) {
			const room = text.along > 0 ? text.along + trunk : 0;
			if (Math.abs(from.along - to.along) >= 1) {
				// A line that runs beside both shapes has their halves too for its text.
				const [first, last] = from.along < to.along ? [link.from, link.to] : [link.to, link.from];
				const beside = isBeside(link.leaves.side) && isBeside(link.arrives.side);
				const spare = beside ? extentOf(first).along[1] + extentOf(last).along[0] : 0;
				need(along, 'along', link.from, link.to, room - spare);
			}
		} else {
			need(across, 'across', link.from, link.to, Math.max(gaps.line, text.across));
		}
		// A line that turns towards a shape beside the path needs room to be seen on both parts.
		const turns = isBeside(link.leaves.side);
		const enters = isBeside(link.arrives.side);
		if (from.across !== to.across && from.along !== to.along && (turns || enters)) {
			need(across, 'across', link.from, link.to, gaps.line);
		}
	}
	const [alongAt, acrossAt] = [spread(along), spread(across)];
	return new Map(
		ids.map((id) => [id, { x: alongAt(spotOf(id).along), y: acrossAt(spotOf(id).across) }]),
	);
}

function isBeside(side: FlowSide): boolean {
	return side === 'before' || side === 'after';
}

/** Moves whole steps apart until there is room everywhere. Places between two steps go along. */
function spread(needs: readonly Need[]): (place: number) => number {
	const ends = needs.flatMap(({ from, to }) => [from, to]);
	const first = Math.floor(Math.min(0, ...ends));
	const last = Math.ceil(Math.max(0, ...ends));
	const steps = Array.from({ length: last - first }, () => 0);
	const at = (place: number): number =>
		steps.reduce((sum, size, index) => sum + size * covered(index, first, place), 0);
	const shares = ({ from, to }: Need): number[] =>
		steps.map((_, index) => covered(index, first, to) - covered(index, first, from));
	for (const need of needs.toSorted((a, b) => a.to - a.from - (b.to - b.from))) {
		const missing = need.room - (at(need.to) - at(need.from));
		if (missing <= 0) continue;
		const parts = shares(need);
		const weight = parts.reduce((sum, part) => sum + part * part, 0);
		for (const [index, part] of parts.entries()) {
			steps[index] = (steps[index] as number) + (missing * part) / weight;
		}
	}
	return at;
}

/** How much of one whole step lies before a place. */
function covered(index: number, first: number, place: number): number {
	return Math.min(1, Math.max(0, place - first - index));
}
