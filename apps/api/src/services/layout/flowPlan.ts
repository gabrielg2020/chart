import type { Id } from '@chart/diagram';
import { backwardLinks } from './loops.ts';

/**
 * Sides seen along the flow: `ahead` is where it goes and `behind` where it comes from. `after` is
 * below a flow to the right and to the right of a flow down. `before` is opposite that.
 */
export type FlowSide = 'ahead' | 'behind' | 'before' | 'after';

export interface FlowLink {
	id: Id;
	from: Id;
	to: Id;
}

/** A place in steps rather than in units: `along` the flow, and in which lane `across` it. */
export interface Spot {
	along: number;
	across: number;
}

export interface PlannedEnd {
	side: FlowSide;
	/** Meets the shape in the middle of the side, where other lines may join it. */
	isShared: boolean;
}

export interface PlannedLink extends FlowLink {
	leaves: PlannedEnd;
	arrives: PlannedEnd;
}

export interface FlowPlan {
	spots: Map<Id, Spot>;
	links: PlannedLink[];
}

export interface FlowInput {
	/** In the order that shapes beside each other should keep. */
	ids: readonly Id[];
	links: readonly FlowLink[];
	/** Reads from top to bottom, where loops run round the outside instead of over the top. */
	isDown: boolean;
	/** In rows that go through several frames, where lines turn only beside those. */
	isStaged?: boolean;
}

/** From here on, lines at one place share it instead of each taking a side of their own. */
const leastFan = 3;
const furthestLane = 6;
const mostToOrder = 7;

interface LoopStep {
	/** The steps on the way back, in order. */
	steps: Id[];
	from: Id;
	to: Id;
}

/** Places the shapes of one connected flow, or returns null when it is too tangled for that. */
export function planFlow(input: FlowInput): FlowPlan | null {
	return planPairs(input) ?? planTree(input) ?? new FlowPlanner(input).plan();
}

/** Whether every shape is either the start or the end of links, never both. */
export function arePairs(links: readonly FlowLink[]): boolean {
	const starts = new Set(links.map(({ from }) => from));
	return links.every(({ to }) => !starts.has(to));
}

/** Two lists rather than one shape that splits up or comes together. */
export function areLists(links: readonly FlowLink[]): boolean {
	const count = (end: 'from' | 'to'): number => new Set(links.map((link) => link[end])).size;
	return arePairs(links) && count('from') > 1 && count('to') > 1;
}

export interface FramedInput {
	ids: readonly Id[];
	links: readonly FlowLink[];
	/** The frames in order, each with what is in it. */
	frames: readonly (readonly Id[])[];
}

/** People or teams with a lane each: one step after the other, each in the lane it belongs to. */
export function planLanes({ ids, links, frames }: FramedInput): FlowPlan {
	const forward = withoutReturns(ids, links);
	const ranks = ranksOf(ids, forward);
	const spots = new Map<Id, Spot>();
	let top = 0;
	for (const members of frames) {
		const taken = new Map<number, number>();
		for (const id of members) {
			const along = ranks.get(id) ?? 0;
			const row = taken.get(along) ?? 0;
			taken.set(along, row + 1);
			spots.set(id, { along, across: top + row });
		}
		top += Math.max(1, ...taken.values());
	}
	const plan = new FlowPlanner({ ids, links: forward, isDown: false }).planAt(spots);
	const kept = new Set(forward);
	const returns = links
		.filter((link) => !kept.has(link))
		.flatMap((link) => returnAbove(link, spots, frames) ?? []);
	return { spots, links: [...withOwnCorners(plan.links, spots), ...returns] };
}

/** Two lines that leave for different lanes go their own ways from the start. */
function withOwnCorners(
	links: readonly PlannedLink[],
	spots: ReadonlyMap<Id, Spot>,
): PlannedLink[] {
	const leaving = Map.groupBy(links, ({ from }) => from);
	const sideOf = ({ from, to }: FlowLink): FlowSide | null => {
		const [start, end] = [spots.get(from) as Spot, spots.get(to) as Spot];
		if (end.across === start.across) return 'ahead';
		const isInTheWay = [...spots.values()].some(({ along, across }) => {
			const isBeside =
				along === start.along && (across - start.across) * (across - end.across) <= 0;
			const isBefore = across === end.across && along > start.along && along < end.along;
			return (isBeside && across !== start.across) || isBefore;
		});
		if (isInTheWay) return null;
		return end.across < start.across ? 'before' : 'after';
	};
	return links.map((link) => {
		const pair = leaving.get(link.from) as PlannedLink[];
		if (pair.length !== 2) return link;
		const [one, other] = pair.map(sideOf);
		if (!one || !other || one === other) return link;
		return { ...link, leaves: { side: sideOf(link) as FlowSide, isShared: false } };
	});
}

/** A line back within one lane goes over the shapes in it, from top to top. */
function returnAbove(
	link: FlowLink,
	spots: ReadonlyMap<Id, Spot>,
	frames: readonly (readonly Id[])[],
): PlannedLink | null {
	const frame = frames.find((members) => members.includes(link.from));
	if (!frame?.includes(link.to)) return null;
	const top = Math.min(...frame.map((id) => (spots.get(id) as Spot).across));
	const isOnTop = [link.from, link.to].every((id) => spots.get(id)?.across === top);
	const end: PlannedEnd = { side: 'before', isShared: false };
	return isOnTop ? { ...link, leaves: end, arrives: end } : null;
}

/** Stages side by side, with their rows level. Null when lines lead back to an earlier stage. */
export function planStages({ ids, links, frames }: FramedInput): FlowPlan | null {
	const stageOf = new Map(frames.flatMap((members, index) => members.map((id) => [id, index])));
	const stage = (id: Id): number => stageOf.get(id) as number;
	const forward = withoutReturns(ids, links);
	if (forward.length < links.length) return null;
	if (links.some(({ from, to }) => stage(from) > stage(to))) return null;
	const inside = ranksOf(
		ids,
		links.filter(({ from, to }) => stage(from) === stage(to)),
	);
	const starts: number[] = [];
	let next = 0;
	for (const members of frames) {
		starts.push(next);
		next += Math.max(...members.map((id) => inside.get(id) ?? 0)) + 1;
	}
	const along = (id: Id): number => (starts[stage(id)] as number) + (inside.get(id) ?? 0);

	const spots = new Map<Id, Spot>();
	const taken = new Set<string>();
	const place = (id: Id, wanted: number): void => {
		let across = wanted;
		while (taken.has(`${along(id)} ${across}`)) across += 1;
		taken.add(`${along(id)} ${across}`);
		spots.set(id, { along: along(id), across });
	};
	const arriving = groupLinks(links, 'to');
	for (const id of ids.toSorted((a, b) => along(a) - along(b))) {
		const rows = (arriving.get(id) ?? []).map(({ from }) => spots.get(from)?.across ?? 0);
		place(id, Math.min(...(rows.length > 0 ? rows : [0])));
	}
	return new FlowPlanner({ ids, links, isDown: false, isStaged: true }).planAt(spots);
}

function withoutReturns(ids: readonly Id[], links: readonly FlowLink[]): FlowLink[] {
	const members = links.map((link) => ({ link, fromMember: link.from, toMember: link.to }));
	const back = new Set(backwardLinks(ids, members).map(({ link }) => link));
	return links.filter((link) => !back.has(link));
}

function ranksOf(ids: readonly Id[], links: readonly FlowLink[]): Map<Id, number> {
	const arriving = groupLinks(links, 'to');
	const ranks = new Map<Id, number>();
	const rank = (id: Id): number => {
		const known = ranks.get(id);
		if (known !== undefined) return known;
		const found = Math.max(-1, ...(arriving.get(id) ?? []).map(({ from }) => rank(from))) + 1;
		ranks.set(id, found);
		return found;
	};
	for (const id of ids) rank(id);
	return ranks;
}

function groupLinks(links: readonly FlowLink[], end: 'from' | 'to'): Map<Id, FlowLink[]> {
	return Map.groupBy(links, (link) => link[end]);
}

/** Links from one list to another. The first keeps its order, and the second gives way. */
function planPairs({ ids, links }: FlowInput): FlowPlan | null {
	const leaving = groupLinks(links, 'from');
	const arriving = groupLinks(links, 'to');
	if (links.some(({ from, to }) => arriving.has(from) || leaving.has(to))) return null;
	const first = ids.filter((id) => leaving.has(id));
	const second = ids.filter((id) => arriving.has(id));
	if (first.length < 2 || second.length < 2) return null;
	const placeOf = new Map(first.map((id, index) => [id, index]));
	const shift = (first.length - second.length) / 2;
	const costOf = (order: readonly Id[]): number => {
		const lanes = new Map(order.map((id, index) => [id, index]));
		const ends = links.map(
			({ from, to }) => [placeOf.get(from), lanes.get(to)] as [number, number],
		);
		let cost = 0;
		ends.forEach(([a, b], index) => {
			for (const [c, d] of ends.slice(index + 1)) if ((a - c) * (b - d) < 0) cost += 100;
			cost += Math.abs(a - b - shift);
		});
		return cost;
	};
	const order = second.length <= mostToOrder ? cheapestOrder(second, costOf) : byMiddle();
	function byMiddle(): Id[] {
		const middle = (id: Id): number => {
			const lanes = (arriving.get(id) ?? []).map(({ from }) => placeOf.get(from) ?? 0);
			return lanes.reduce((sum, lane) => sum + lane, 0) / lanes.length;
		};
		return second.toSorted((a, b) => middle(a) - middle(b));
	}
	const spots = new Map<Id, Spot>();
	first.forEach((id, across) => {
		spots.set(id, { along: 0, across });
	});
	order.forEach((id, index) => {
		spots.set(id, { along: 1, across: index + shift });
	});
	return {
		spots,
		links: links.map((link) => ({
			...link,
			leaves: { side: 'ahead', isShared: (leaving.get(link.from)?.length ?? 0) > 1 },
			// Joined at both ends, lines would seem to link everything to everything.
			arrives: { side: 'behind', isShared: false },
		})),
	};
}

function cheapestOrder(ids: readonly Id[], costOf: (order: readonly Id[]) => number): Id[] {
	let best = [...ids];
	let lowest = costOf(best);
	const visit = (done: Id[], left: readonly Id[]): void => {
		if (left.length === 0) {
			const cost = costOf(done);
			if (cost < lowest) {
				best = [...done];
				lowest = cost;
			}
			return;
		}
		for (const id of left) {
			visit(
				[...done, id],
				left.filter((other) => other !== id),
			);
		}
	};
	visit([], ids);
	return best;
}

/** A hierarchy read from the top: every parent over the middle of its children. */
function planTree({ ids, links, isDown }: FlowInput): FlowPlan | null {
	const arriving = groupLinks(links, 'to');
	const leaving = groupLinks(links, 'from');
	const roots = ids.filter((id) => !arriving.has(id));
	const isTree = roots.length === 1 && links.length === ids.length - 1;
	const branches = [...leaving.values()].filter((children) => children.length > 1).length;
	if (!isDown || !isTree || branches === 0) return null;
	const spots = new Map<Id, Spot>();
	let nextLane = 0;
	const place = (id: Id, along: number): number => {
		const children = ids.filter((child) => arriving.get(child)?.[0]?.from === id);
		const lanes = children.map((child) => place(child, along + 1));
		const across =
			lanes.length > 0 ? ((lanes[0] as number) + (lanes.at(-1) as number)) / 2 : nextLane++;
		spots.set(id, { along, across });
		return across;
	};
	place(roots[0] as Id, 0);
	return {
		spots,
		links: links.map((link) => ({
			...link,
			leaves: { side: 'ahead', isShared: (leaving.get(link.from)?.length ?? 0) > 1 },
			arrives: { side: 'behind', isShared: false },
		})),
	};
}

/**
 * Lays the main path out in a straight line and everything else around it. A single side step goes
 * beside the shape it comes from, three or more fan out evenly, and steps that lead back go on the
 * other side of the main path, next to the shape they return to.
 */
class FlowPlanner {
	readonly #ids: readonly Id[];
	readonly #isDown: boolean;
	readonly #isStaged: boolean;
	readonly #links: readonly FlowLink[];
	readonly #loops: LoopStep[] = [];
	/** Lines that go back without a step on the way. */
	readonly #returns = new Set<Id>();
	readonly #leaving = new Map<Id, Id[]>();
	readonly #arriving = new Map<Id, Id[]>();
	readonly #ranks = new Map<Id, number>();
	readonly #heights = new Map<Id, number>();
	readonly #spots = new Map<Id, Spot>();
	readonly #runs: { from: number; to: number; across: number }[] = [];
	readonly #ownSteps = new Map<Id, Id[]>();

	constructor({ ids, links, isDown, isStaged = false }: FlowInput) {
		this.#ids = ids;
		this.#isDown = isDown;
		this.#isStaged = isStaged;
		this.#links = links;
	}

	plan(): FlowPlan | null {
		const core = this.#withoutLoops();
		if (!core) return null;
		this.#rank(core);
		this.#placeAhead(this.#firstOfMainPath(core), 0);
		if (!this.#placeBranches(core) || !this.#placeLoops()) return null;
		if (this.#spots.size !== this.#ids.length) return null;
		this.#moveEndBesideBranch();
		return { spots: this.#spots, links: this.#withEnds() };
	}

	/** Leaves the places to somebody else and only decides where the lines meet the shapes. */
	planAt(spots: ReadonlyMap<Id, Spot>): FlowPlan {
		for (const [id, spot] of spots) this.#spots.set(id, spot);
		for (const link of this.#links) this.#noteForward(link);
		return { spots: this.#spots, links: this.#withEnds() };
	}

	// Reading the flow

	#noteForward({ from, to }: FlowLink): void {
		this.#leaving.set(from, [...(this.#leaving.get(from) ?? []), to]);
		this.#arriving.set(to, [...(this.#arriving.get(to) ?? []), from]);
	}

	/** Sets the loops apart and returns what is left, or null when a way back is no simple one. */
	#withoutLoops(): Id[] | null {
		const members = this.#links.map((link) => ({ link, fromMember: link.from, toMember: link.to }));
		const back = new Set(backwardLinks(this.#ids, members).map(({ link }) => link));
		const into = groupLinks(this.#links, 'to');
		const out = groupLinks(this.#links, 'from');
		const inLoops = new Set<Id>();
		for (const link of back) {
			const steps: Id[] = [];
			let at = link.from;
			while (into.get(at)?.length === 1 && out.get(at)?.length === 1 && at !== link.to) {
				steps.unshift(at);
				at = (into.get(at) as [FlowLink])[0].from;
			}
			if (steps.length === 0 || at === steps[0]) {
				this.#returns.add(link.id);
				continue;
			}
			// With nowhere else to go, these steps are the main path and only their last line goes back.
			if ((out.get(at)?.length ?? 0) < 2) {
				this.#returns.add(link.id);
				continue;
			}
			for (const step of steps) inLoops.add(step);
			this.#loops.push({ steps, from: at, to: link.to });
			if (at !== link.to) continue;
			if (steps.length > 1) return null;
			this.#ownSteps.set(at, [...(this.#ownSteps.get(at) ?? []), ...steps]);
		}
		for (const link of this.#links) {
			if (back.has(link) || inLoops.has(link.from) || inLoops.has(link.to)) continue;
			this.#noteForward(link);
		}
		return this.#ids.filter((id) => !inLoops.has(id));
	}

	#next(id: Id): Id[] {
		return this.#inOrder(new Set(this.#leaving.get(id)));
	}

	#previous(id: Id): Id[] {
		return this.#inOrder(new Set(this.#arriving.get(id)));
	}

	#inOrder(ids: ReadonlySet<Id>): Id[] {
		return this.#ids.filter((id) => ids.has(id));
	}

	#rank(core: readonly Id[]): void {
		const rank = (id: Id): number => {
			const known = this.#ranks.get(id);
			if (known !== undefined) return known;
			const found = Math.max(-1, ...this.#previous(id).map(rank)) + 1;
			this.#ranks.set(id, found);
			return found;
		};
		const height = (id: Id): number => {
			const known = this.#heights.get(id);
			if (known !== undefined) return known;
			const found = Math.max(-1, ...this.#next(id).map(height)) + 1;
			this.#heights.set(id, found);
			return found;
		};
		for (const id of core) {
			rank(id);
			height(id);
		}
	}

	#height(id: Id): number {
		return this.#heights.get(id) ?? 0;
	}

	#highest(ids: readonly Id[]): Id {
		const most = Math.max(...ids.map((id) => this.#height(id)));
		const highest = ids.filter((id) => this.#height(id) === most);
		// Among equals the one in the middle, so that a fan stays in the order it was given.
		const isEvenFan = highest.length === ids.length && ids.length >= leastFan;
		return highest[isEvenFan ? Math.floor((ids.length - 1) / 2) : 0] as Id;
	}

	#firstOfMainPath(core: readonly Id[]): Id {
		return this.#highest(core.filter((id) => this.#previous(id).length === 0));
	}

	/** The shape that the path goes straight on to. */
	#mainAfter(id: Id): Id | null {
		const next = this.#next(id).filter((other) => !this.#spots.has(other));
		if (next.length === 0) return null;
		if (this.#isDown && next.length === 2) {
			const calm = next.filter((other) => !this.#leadsIntoLoop(other));
			if (calm.length === 1 && this.#meetAgain(next as [Id, Id])) return calm[0] as Id;
		}
		return this.#highest(next);
	}

	#allAfter(id: Id): Set<Id> {
		const found = new Set([id]);
		for (const at of found) for (const next of this.#next(at)) found.add(next);
		return found;
	}

	#meetAgain([a, b]: [Id, Id]): boolean {
		const after = this.#allAfter(a);
		return [...this.#allAfter(b)].some((id) => after.has(id));
	}

	#leadsIntoLoop(id: Id): boolean {
		const after = this.#allAfter(id);
		return this.#loops.some(({ from }) => after.has(from));
	}

	// Placing

	#spot(id: Id): Spot {
		return this.#spots.get(id) as Spot;
	}

	#isFree(along: number, across: number): boolean {
		for (const spot of this.#spots.values()) {
			if (Math.abs(spot.along - along) < 1 && Math.abs(spot.across - across) < 1) return false;
		}
		return !this.#runs.some(
			(run) => Math.abs(run.across - across) < 1 && run.from < along + 0.5 && run.to > along - 0.5,
		);
	}

	#isRowFree(from: number, to: number, across: number): boolean {
		for (let along = from; along <= to; along += 0.5) {
			if (!this.#isFree(along, across)) return false;
		}
		return true;
	}

	/** Follows a path straight on, as far as there is something new. */
	#placeAhead(start: Id, across: number): void {
		for (let at: Id | null = start; at; at = this.#mainAfter(at)) {
			this.#spots.set(at, { along: this.#ranks.get(at) as number, across });
		}
	}

	#placeBranches(core: readonly Id[]): boolean {
		for (let round = 0; round <= core.length; round += 1) {
			const left = core.filter((id) => !this.#spots.has(id));
			const ownLeft = [...this.#ownSteps].filter(([, steps]) =>
				steps.some((step) => !this.#spots.has(step)),
			);
			if (left.length === 0 && ownLeft.length === 0) return true;
			const placed = this.#placeFan(core) ?? this.#placeSidePath(core) ?? this.#placeSources(core);
			if (!placed) return false;
		}
		return false;
	}

	#fanOf(id: Id): Id[] {
		return [...(this.#ownSteps.get(id) ?? []), ...this.#next(id)];
	}

	/** Three or more shapes that one leads to, or that lead to one, with the main one in the middle. */
	#placeFan(core: readonly Id[]): boolean | null {
		for (const id of core) {
			if (!this.#spots.has(id)) continue;
			const { along, across } = this.#spot(id);
			const isOwnLoop = this.#ownSteps.has(id);
			const next = this.#fanOf(id);
			if ((next.length >= leastFan || isOwnLoop) && next.some((other) => !this.#spots.has(other))) {
				if (this.#fanOut(next, along + 1, across, this.#ownSteps.get(id)?.length ?? 0)) return true;
				return false;
			}
			const previous = this.#previous(id);
			const sources = previous.filter((other) => !this.#spots.has(other));
			const areSources = sources.every(
				(other) => this.#previous(other).length === 0 && this.#next(other).length === 1,
			);
			if (previous.length >= leastFan && sources.length > 0 && areSources) {
				return this.#fanOut(previous, along - 1, across, 0);
			}
		}
		return null;
	}

	#fanOut(members: readonly Id[], along: number, across: number, ownSteps: number): boolean {
		const placed = members.filter((id) => this.#spots.has(id));
		if (placed.length > 1) return false;
		const main = placed[0] ?? this.#highest(members.slice(ownSteps));
		const others = members.filter((id) => id !== main);
		const middle = Math.max(ownSteps, Math.floor((members.length - 1) / 2));
		const order = others.toSpliced(middle, 0, main);
		const areEnds = members.every(
			(id) => this.#next(id).length + this.#previous(id).length <= 1 && !this.#ownSteps.has(id),
		);
		const isEven = members.length % 2 === 0 && areEnds && ownSteps === 0;
		if (isEven) this.#spots.delete(main);
		for (const [index, id] of order.entries()) {
			if (this.#spots.has(id)) continue;
			const lane = across + index - middle - (isEven ? 0.5 : 0);
			if (!this.#isFree(along, lane)) return false;
			this.#spots.set(id, { along, across: lane });
		}
		return true;
	}

	/** The shortest way beside what is there already, so that longer ones go around it. */
	#placeSidePath(core: readonly Id[]): boolean | null {
		const paths = core.flatMap((from) => {
			if (!this.#spots.has(from)) return [];
			return this.#next(from)
				.filter((id) => !this.#spots.has(id))
				.map((id) => this.#sidePath(from, id));
		});
		const [shortest] = paths.toSorted((a, b) => a.length - b.length);
		if (!shortest) return null;
		const { from, steps, to } = shortest;
		const start = this.#spot(from);
		const hasStraight = this.#next(from).some((id) => this.#spots.has(id));
		if (!hasStraight) {
			const isClear = this.#isRowFree(start.along + 1, start.along + steps.length, start.across);
			if (!isClear) return false;
			this.#putInRow(steps, start.along + 1, start.across);
			return true;
		}
		const lanes = Array.from({ length: furthestLane }, (_, index) => index + 1);
		if (to !== null) {
			const end = this.#spot(to);
			const others = this.#previous(steps[0] as Id).filter(
				(id) => id !== from && this.#spots.has(id),
			);
			const under = Math.max(...others.map((id) => this.#spot(id).along));
			const middle = (start.along + end.along - steps.length + 1) / 2;
			const first =
				others.length > 0 ? Math.max(under, start.along) : Math.max(middle, start.along + 0.5);
			for (const lane of [...lanes, ...lanes.map((lane) => -lane)]) {
				const across = start.across + lane;
				if (!this.#isRowFree(start.along + 0.5, end.along - 0.5, across)) continue;
				this.#putInRow(steps, first, across);
				const last = steps.at(-1) as Id;
				// Reading down, a step that leads back goes under its question, and the way on goes round.
				const turnsOff = this.#isDown && this.#loops.some((loop) => loop.from === last);
				const until = turnsOff ? this.#spot(last).along : end.along;
				this.#runs.push({ from: start.along, to: until, across });
				return true;
			}
			return false;
		}
		// Straight beside the last shape that leads to it, or in the next step when that is taken.
		const beside = Math.max(
			start.along,
			...this.#previous(steps[0] as Id)
				.filter((id) => this.#spots.has(id))
				.map((id) => this.#spot(id).along),
		);
		for (const lane of [1, 2, 3, -1]) {
			for (const along of lane === 1 ? [beside, beside + 1] : [beside + 1]) {
				const across = start.across + lane;
				if (!this.#isRowFree(along, along + steps.length - 1, across)) continue;
				this.#putInRow(steps, along, across);
				return true;
			}
		}
		return false;
	}

	#putInRow(steps: readonly Id[], along: number, across: number): void {
		steps.forEach((id, index) => {
			this.#spots.set(id, { along: along + index, across });
		});
	}

	#sidePath(from: Id, first: Id): { from: Id; steps: Id[]; to: Id | null; length: number } {
		const steps: Id[] = [];
		let to: Id | null = null;
		for (let at: Id | null = first; at; ) {
			steps.push(at);
			const next: Id[] = this.#next(at);
			to = next.find((id) => this.#spots.has(id)) ?? null;
			at = to === null ? this.#mainAfter(at) : null;
		}
		const length = to === null ? steps.length : this.#spot(to).along - this.#spot(from).along + 1;
		return { from, steps, to, length };
	}

	/** A second way into the flow runs beside the first and comes in from the side. */
	#placeSources(core: readonly Id[]): boolean | null {
		for (const id of core) {
			if (!this.#spots.has(id)) continue;
			const [source] = this.#previous(id).filter((other) => !this.#spots.has(other));
			if (source === undefined) continue;
			const steps: Id[] = [];
			for (let at: Id | undefined = source; at !== undefined; at = this.#previous(at)[0]) {
				if (this.#spots.has(at)) return false;
				steps.unshift(at);
			}
			const { along, across } = this.#spot(id);
			for (const lane of [1, 2, 3, -1, -2]) {
				const first = along - steps.length;
				if (!this.#isRowFree(first, along - 0.5, across + lane)) continue;
				this.#putInRow(steps, first, across + lane);
				return true;
			}
			return false;
		}
		return null;
	}

	#placeLoops(): boolean {
		for (const { steps, from, to } of this.#loops) {
			if (from === to) continue;
			const [start, end] = [this.#spot(from), this.#spot(to)];
			if (this.#isDown) {
				const isAhead = steps.length === 1 && this.#isFree(start.along + 1, start.across);
				const spot = isAhead
					? { along: start.along + 1, across: start.across }
					: this.#besideInFlowDown(start);
				if (!spot || steps.length > 1) return false;
				this.#spots.set(steps[0] as Id, spot);
				continue;
			}
			const furthest = end.along + steps.length - 1;
			if (furthest > start.along) return false;
			const top = Math.min(start.across, end.across);
			const across = [1, 2, 3, 4]
				.map((lane) => top - lane)
				.find((lane) =>
					this.#isRowFree(end.along, start.along - (furthest === start.along ? 0 : 0.5), lane),
				);
			if (across === undefined) return false;
			this.#putInRow(steps.toReversed(), end.along, across);
			this.#runs.push({ from: end.along, to: start.along, across });
		}
		return true;
	}

	#besideInFlowDown({ along, across }: Spot): Spot | null {
		const lane = [1, 2, 3].find((step) => this.#isFree(along, across + step));
		return lane === undefined ? null : { along, across: across + lane };
	}

	/** An end that two of several branches lead to goes level with the outer one. */
	#moveEndBesideBranch(): void {
		for (const id of this.#ids) {
			const previous = this.#previous(id);
			const spot = this.#spots.get(id);
			if (!spot || previous.length !== 2 || this.#next(id).length > 0) continue;
			const outer = previous
				.map((other) => this.#spot(other))
				.find((at) => at.across !== spot.across);
			const [first, second] = previous.map((other) => this.#previous(other)[0]);
			if (!outer || !first || first !== second || this.#fanOf(first).length < leastFan) continue;
			this.#spots.delete(id);
			const isFree = this.#isRowFree(outer.along + 1, spot.along, outer.across);
			this.#spots.set(id, isFree ? { ...spot, across: outer.across } : spot);
		}
	}

	// Deciding where lines meet their shapes

	#withEnds(): PlannedLink[] {
		const stepsBack = new Map(this.#loops.flatMap((loop) => loop.steps.map((id) => [id, loop])));
		const planned = this.#links.map((link): PlannedLink => {
			const [leaves, arrives] = this.#sidesOf(link, stepsBack);
			return {
				...link,
				leaves: { side: leaves, isShared: false },
				arrives: { side: arrives, isShared: false },
			};
		});
		const places = new Map<string, { link: PlannedLink; end: 'leaves' | 'arrives' }[]>();
		for (const link of planned) {
			for (const end of ['leaves', 'arrives'] as const) {
				const key = `${end === 'leaves' ? link.from : link.to} ${link[end].side}`;
				places.set(key, [...(places.get(key) ?? []), { link, end }]);
			}
		}
		const groups = [...places.values()].filter((group) => group.length > 1);
		const startsTogether = (group: (typeof groups)[number]): boolean =>
			group.filter(({ end }) => end === 'leaves').length > 1;
		// Joined at both ends, lines would seem to link everything to everything.
		for (const group of groups.toSorted(
			(a, b) => Number(startsTogether(b)) - Number(startsTogether(a)),
		)) {
			const isAmbiguous = group.some(
				({ link, end }) => link[end === 'leaves' ? 'arrives' : 'leaves'].isShared,
			);
			const goesBack = group.some(({ link }) => this.#returns.has(link.id));
			if (!isAmbiguous && !goesBack) for (const { link, end } of group) link[end].isShared = true;
		}
		return planned;
	}

	#sidesOf(link: FlowLink, stepsBack: ReadonlyMap<Id, LoopStep>): [FlowSide, FlowSide] {
		const from = this.#spot(link.from);
		const to = this.#spot(link.to);
		const loop = stepsBack.get(link.from) ?? stepsBack.get(link.to);
		if (loop) return this.#sidesInLoop(link, loop);
		if (this.#returns.has(link.id)) return this.#isDown ? ['after', 'after'] : ['before', 'before'];
		const towards = to.across > from.across ? 'after' : 'before';
		const backTowards = to.across > from.across ? 'before' : 'after';
		if (from.along === to.along) return [towards, backTowards];
		if (to.along < from.along && from.across !== to.across) return [towards, 'ahead'];
		if (from.across === to.across) {
			if (!this.#isBlocked(from, to)) return ['ahead', 'behind'];
			const side = this.#hasNeighbours(from, to, 1) ? 'before' : 'after';
			return [side, side];
		}
		const isFan = this.#fanOf(link.from).length >= leastFan || this.#ownSteps.has(link.from);
		const isFanIn = this.#previous(link.to).length >= leastFan;
		const leaves = isFan || !this.#hasStraight(link, 'from') ? 'ahead' : towards;
		if (!this.#isStaged && this.#isNextStep(from, to) && !isFan && !this.#isBesidePath(link))
			return ['ahead', 'behind'];
		const enters = isFanIn || !this.#hasStraight(link, 'to') || this.#isTakenAhead(link.from);
		return [leaves, enters ? 'behind' : backTowards];
	}

	#sidesInLoop({ from, to }: FlowLink, loop: LoopStep): [FlowSide, FlowSide] {
		const [start, end] = [this.#spot(from), this.#spot(to)];
		if (loop.from === loop.to) {
			if (from === loop.from) return ['ahead', 'behind'];
			return ['before', 'before'];
		}
		if (this.#isDown) {
			if (from === loop.from)
				return start.across === end.across ? ['ahead', 'behind'] : ['after', 'before'];
			return [start.across === this.#spot(loop.from).across ? 'after' : 'behind', 'after'];
		}
		if (from === loop.from) return ['before', start.along === end.along ? 'after' : 'ahead'];
		return to === loop.to ? ['after', 'before'] : ['behind', 'ahead'];
	}

	/** A dead end in the next step, because there was no room beside the shape it comes from. */
	#isNextStep(from: Spot, to: Spot): boolean {
		return to.along === from.along + 1 && Math.abs(to.across - from.across) >= 1;
	}

	#isBesidePath({ from, to }: FlowLink): boolean {
		const isDeadEnd = [...this.#allAfter(to)].every(
			(id) => this.#spot(id).across === this.#spot(to).across,
		);
		return !isDeadEnd || this.#previous(to).length > 1 || !this.#hasStraight({ from, to }, 'from');
	}

	/** A step back sits where the line would go on, so that has to leave from the side. */
	#isTakenAhead(id: Id): boolean {
		const { along, across } = this.#spot(id);
		return this.#loops.some(({ steps, from }) => {
			const step = this.#spots.get(steps[0] as Id);
			return this.#isDown && from === id && step?.along === along + 1 && step.across === across;
		});
	}

	#hasStraight(link: Pick<FlowLink, 'from' | 'to'>, end: 'from' | 'to'): boolean {
		const own = this.#spot(link[end]);
		if (end === 'from' && this.#isTakenAhead(link.from)) return true;
		const others = end === 'from' ? this.#next(link.from) : this.#previous(link.to);
		return others.some((id) => {
			if (id === link[end === 'from' ? 'to' : 'from']) return false;
			const other = this.#spot(id);
			return other.across === own.across && !this.#isBlocked(own, other);
		});
	}

	#isBlocked(from: Spot, to: Spot): boolean {
		const [low, high] = [Math.min(from.along, to.along), Math.max(from.along, to.along)];
		return [...this.#spots.values()].some(
			({ along, across }) => along > low && along < high && Math.abs(across - from.across) < 0.5,
		);
	}

	#hasNeighbours(from: Spot, to: Spot, lane: number): boolean {
		return [...this.#spots.values()].some(
			({ along, across }) =>
				along >= from.along && along <= to.along && Math.abs(across - from.across - lane) < 1,
		);
	}
}
