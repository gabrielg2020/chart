import type { Point } from '../model/schema.ts';
import type { Box, Direction } from './box.ts';
import { type Effort, workDone } from './effort.ts';
import type { Solid } from './solids.ts';

/** Clear space a line keeps from every shape when there is room for it. */
export const Margin = 14;
/** What one bend is worth, as extra length. */
export const BendCost = 100;

/** On long lines a slightly dearer way that is found much sooner is good enough. */
const longLine = 900;
const greedPerUnit = 0.00005;
const mostGreed = 0.08;
/** Steps after which a search that is getting nowhere heads for its goal more and more directly. */
const patience = [800, 2_000, 4_000] as const;
const impatientGreed = [1.3, 2, 6] as const;

/** A large grid does without lines that are almost in the same place as others. */
const manyLines = 70;
const closeLines = 9;

const hardPad = 1.5;
const tightPad = 6;
const looseCost = 0.5;
const tightCost = 2;
const frameGap = 10;
const alongFrameCost = 1.5;
/** What it costs to cross a container's title the short way: a few bends, but never a wall. */
const titleCost = 400;
const titlePad = 3;
const headerCost = 4;
/** Extra cost of each unit inside a shape, once it is known that there is no way around. */
const trespassCost = 12;

export interface SearchStart {
	x: number;
	y: number;
	direction: Direction;
	cost: number;
}

export interface SearchGoal {
	x: number;
	y: number;
	/** The way the line must be heading when it arrives, or null when it does not matter. */
	direction: Direction | null;
	cost: number;
}

export interface SearchResult {
	points: Point[];
	start: number;
	goal: number;
	cost: number;
	/** The least any line between these ends could have cost. */
	bound: number;
}

/** How two places on the grid relate: joined, walled in, or only cut off by the grid's edge. */
export type Reach = 'joined' | 'enclosed' | 'beyond';

export interface GridOptions {
	window: Box;
	bodies: Box[];
	outers: Box[];
	frames: Solid[];
	/** Extra grid lines, which must include the coordinates of every start and goal. */
	xs: number[];
	ys: number[];
	/** Lets lines cross shapes at a high cost, for when there is no other way. */
	mayTrespass: boolean;
	/** Above this many lines each way, the grid gets by with evenly spaced ones. */
	mostLines: number;
}

/**
 * A sparse grid of the places where a line might usefully run: beside every shape, halfway through
 * every narrow gap, and level with the ends. Searching it finds the cheapest right-angled line,
 * where cost is length plus bends plus penalties for running close to things.
 *
 * One instance is reused for every line, because its arrays are the expensive part.
 */
export class RouteGrid {
	private xs: number[] = [];
	private ys: number[] = [];
	private columns = 0;
	private rows = 0;
	/** Cost of moving right from a crossing to the next one. */
	private across = new Float64Array(0);
	/** Cost of moving down from a crossing to the next one. */
	private down = new Float64Array(0);

	private costs = new Float64Array(0);
	private parents = new Int32Array(0);
	private stamps = new Uint32Array(0);
	private closed = new Uint8Array(0);
	private stamp = 0;

	private heapKeys = new Float64Array(1024);
	private heapTies = new Float64Array(1024);
	private heapStates = new Int32Array(1024);
	private heapSize = 0;
	/** Whether the last search stopped because it had used up its steps. */
	isSpent = false;

	build(options: GridOptions): void {
		const { window, bodies, outers, frames, mayTrespass, mostLines } = options;
		const linesFor = (extra: readonly number[], ...edges: Edges): number[] =>
			gridLines(extra, outers, frames, window, mostLines, edges);
		this.xs = linesFor(options.xs, 'left', 'right', 'top', 'bottom');
		this.ys = linesFor(options.ys, 'top', 'bottom', 'left', 'right');
		this.columns = this.xs.length;
		this.rows = this.ys.length;
		this.resetCosts();
		workDone.steps += bodies.length + frames.length;
		for (const body of bodies) {
			this.addZone(body, Margin, looseCost, true, true);
			this.addZone(body, tightPad, tightCost, true, true);
		}
		for (const { rect, title, header } of frames) {
			const pad = frameGap - 0.5;
			this.addZone({ ...rect, right: rect.left }, pad, alongFrameCost, false, true);
			this.addZone({ ...rect, left: rect.right }, pad, alongFrameCost, false, true);
			this.addZone({ ...rect, bottom: rect.top }, pad, alongFrameCost, true, false);
			this.addZone({ ...rect, top: rect.bottom }, pad, alongFrameCost, true, false);
			if (header) this.addZone(header, titlePad, headerCost, true, true);
			if (!title) continue;
			const depth = Math.min(title.right - title.left, title.bottom - title.top) + titlePad * 2;
			this.addZone(title, titlePad, titleCost / depth, true, true);
		}
		const wallCost = mayTrespass ? trespassCost : Number.POSITIVE_INFINITY;
		for (const body of bodies) this.addZone(body, hardPad, wallCost, true, true);
	}

	private resetCosts(): void {
		const { xs, ys, columns, rows } = this;
		const cells = columns * rows;
		if (this.across.length < cells) {
			const size = Math.ceil(cells * 1.5);
			this.across = new Float64Array(size);
			this.down = new Float64Array(size);
			this.costs = new Float64Array(size * 4);
			this.parents = new Int32Array(size * 4);
			this.stamps = new Uint32Array(size * 4);
			this.closed = new Uint8Array(size * 4);
			this.stamp = 0;
		}
		for (let row = 0; row < rows; row++) {
			const drop = row + 1 < rows ? (ys[row + 1] as number) - (ys[row] as number) : 0;
			const offset = row * columns;
			for (let column = 0; column < columns; column++) {
				this.across[offset + column] =
					column + 1 < columns ? (xs[column + 1] as number) - (xs[column] as number) : 0;
				this.down[offset + column] = drop;
			}
		}
	}

	/** Makes every move inside the box, grown by `pad`, cost more for each unit of its length. */
	private addZone(
		box: Box,
		pad: number,
		cost: number,
		isForAcross: boolean,
		isForDown: boolean,
	): void {
		const { xs, ys, columns, rows } = this;
		const left = box.left - pad + 0.01;
		const right = box.right + pad - 0.01;
		const top = box.top - pad + 0.01;
		const bottom = box.bottom + pad - 0.01;
		const firstColumn = lowerBound(xs, left);
		const firstRow = lowerBound(ys, top);
		if (isForAcross) {
			for (let row = firstRow; row < rows && (ys[row] as number) < bottom; row++) {
				for (let column = Math.max(0, firstColumn - 1); column + 1 < columns; column++) {
					const from = Math.max(left, xs[column] as number);
					if (from >= right) break;
					const length = Math.min(right, xs[column + 1] as number) - from;
					if (length <= 0) continue;
					const index = row * columns + column;
					this.across[index] = (this.across[index] as number) + length * cost;
				}
			}
		}
		if (isForDown) {
			for (let row = Math.max(0, firstRow - 1); row + 1 < rows; row++) {
				const from = Math.max(top, ys[row] as number);
				if (from >= bottom) break;
				const length = Math.min(bottom, ys[row + 1] as number) - from;
				if (length <= 0) continue;
				for (let column = firstColumn; column < columns; column++) {
					if ((xs[column] as number) >= right) break;
					const index = row * columns + column;
					this.down[index] = (this.down[index] as number) + length * cost;
				}
			}
		}
	}

	private crossingAt(x: number, y: number): number {
		const column = lowerBound(this.xs, x);
		const row = lowerBound(this.ys, y);
		return this.xs[column] === x && this.ys[row] === y ? row * this.columns + column : -1;
	}

	private nextStamp(): void {
		this.stamp++;
		if (this.stamp === 0xffffffff) {
			this.stamps.fill(0);
			this.stamp = 1;
		}
	}

	search(
		starts: readonly SearchStart[],
		goals: readonly SearchGoal[],
		{ steps: mostSteps, patience: share }: Effort,
	): SearchResult | null {
		const { xs, ys, columns, across, down, costs, parents, stamps, closed } = this;
		this.nextStamp();
		this.heapSize = 0;
		this.isSpent = false;
		const { stamp } = this;
		let greed = 1;
		const goalCrossings = goals.map((goal) => this.crossingAt(goal.x, goal.y));
		const goalBase = columns * this.rows * 4;
		const estimate = (x: number, y: number, direction: number): number => {
			let best = Number.POSITIVE_INFINITY;
			for (let index = 0; index < goals.length; index++) {
				const goal = goals[index] as SearchGoal;
				const deltaX = goal.x - x;
				const deltaY = goal.y - y;
				const bends = fewestBends(direction, goal.direction, deltaX, deltaY);
				const total = Math.abs(deltaX) + Math.abs(deltaY) + bends * BendCost + goal.cost;
				if (total < best) best = total;
			}
			return best;
		};
		let lapses = 0;
		// A place is only looked at again when that makes it cheaper, and once patience has run out not
		// even then. So a search never takes more steps than its patience and four for each crossing.
		const reach = (state: number, cost: number, parent: number, x: number, y: number): void => {
			if (stamps[state] === stamp) {
				if (!(cost < (costs[state] as number))) return;
				if (closed[state] === 1 && lapses === patience.length) return;
			}
			stamps[state] = stamp;
			closed[state] = 0;
			costs[state] = cost;
			parents[state] = parent;
			const rest = estimate(x, y, state & 3) * greed;
			this.push(cost + rest, rest, state);
		};
		let bound = Number.POSITIVE_INFINITY;
		for (const { x, y, direction, cost } of starts) {
			bound = Math.min(bound, cost + estimate(x, y, direction));
		}
		greed += Math.min(mostGreed, Math.max(0, bound - longLine) * greedPerUnit);
		starts.forEach((start, index) => {
			const crossing = this.crossingAt(start.x, start.y);
			if (crossing >= 0) {
				reach(crossing * 4 + start.direction, start.cost, -1 - index, start.x, start.y);
			}
		});
		let bestGoalCost = Number.POSITIVE_INFINITY;
		const goalParents = goals.map(() => -1);
		let steps = 0;
		while (this.heapSize > 0) {
			if (steps === mostSteps) {
				this.isSpent = true;
				return null;
			}
			workDone.steps++;
			if (steps++ >= (patience[lapses] ?? Number.POSITIVE_INFINITY) * share) {
				if (lapses === 2 && this.reach(starts, goals) !== 'joined') return null;
				greed = impatientGreed[lapses] as number;
				lapses++;
				this.reorder((state) => {
					if (state >= goalBase) return [bestGoalCost, -1];
					const column = (state >> 2) % columns;
					const row = ((state >> 2) - column) / columns;
					const rest = estimate(xs[column] as number, ys[row] as number, state & 3) * greed;
					return [(costs[state] as number) + rest, rest];
				});
			}
			const state = this.pop();
			if (state >= goalBase) {
				const goal = state - goalBase;
				return this.trace(goalParents[goal] as number, goal, bestGoalCost, bound);
			}
			if (closed[state] === 1) continue;
			closed[state] = 1;
			const crossing = state >> 2;
			const direction = state & 3;
			const cost = costs[state] as number;
			for (let index = 0; index < goals.length; index++) {
				if (goalCrossings[index] !== crossing) continue;
				const goal = goals[index] as SearchGoal;
				if (goal.direction !== null && (goal.direction ^ 2) === direction) continue;
				const turn = goal.direction === null || goal.direction === direction ? 0 : BendCost;
				const total = cost + turn + goal.cost;
				if (total >= bestGoalCost) continue;
				bestGoalCost = total;
				goalParents[index] = state;
				this.push(total, -1, goalBase + index);
			}
			const column = crossing % columns;
			const row = (crossing - column) / columns;
			for (let next = 0; next < 4; next++) {
				if ((next ^ 2) === direction) continue;
				let to: number;
				let step: number;
				let toColumn = column;
				let toRow = row;
				if (next === 0) {
					if (column + 1 >= columns) continue;
					step = across[crossing] as number;
					to = crossing + 1;
					toColumn++;
				} else if (next === 2) {
					if (column === 0) continue;
					step = across[crossing - 1] as number;
					to = crossing - 1;
					toColumn--;
				} else if (next === 1) {
					if (row + 1 >= this.rows) continue;
					step = down[crossing] as number;
					to = crossing + columns;
					toRow++;
				} else {
					if (row === 0) continue;
					step = down[crossing - columns] as number;
					to = crossing - columns;
					toRow--;
				}
				if (step === Number.POSITIVE_INFINITY) continue;
				const total = cost + step + (next === direction ? 0 : BendCost);
				reach(to * 4 + next, total, state, xs[toColumn] as number, ys[toRow] as number);
			}
		}
		return null;
	}

	/**
	 * Whether any line joins the two places. Grows from both at once, so a boxed-in end is found
	 * out quickly instead of after searching the whole page.
	 */
	reach(from: readonly Point[], to: readonly Point[]): Reach {
		const { columns, rows, across, down } = this;
		const owners = new Uint8Array(columns * rows);
		const queues: [number[], number[]] = [[], []];
		const heads: [number, number] = [0, 0];
		const touchesEdge: [boolean, boolean] = [false, false];
		for (const side of [0, 1] as const) {
			for (const point of side === 0 ? from : to) {
				const crossing = this.crossingAt(point.x, point.y);
				if (crossing < 0 || owners[crossing] === side + 1) continue;
				if (owners[crossing] !== 0) return 'joined';
				owners[crossing] = side + 1;
				queues[side].push(crossing);
			}
		}
		while (true) {
			for (const side of [0, 1] as const) {
				const queue = queues[side];
				if (heads[side] >= queue.length) return touchesEdge[side] ? 'beyond' : 'enclosed';
				const crossing = queue[heads[side]++] as number;
				const column = crossing % columns;
				const isFirstRow = crossing < columns;
				const isLastRow = crossing >= (rows - 1) * columns;
				if (column === 0 || column === columns - 1 || isFirstRow || isLastRow) {
					touchesEdge[side] = true;
				}
				for (let way = 0; way < 4; way++) {
					let next = -1;
					if (way === 0 && column + 1 < columns && isOpen(across[crossing])) next = crossing + 1;
					if (way === 2 && column > 0 && isOpen(across[crossing - 1])) next = crossing - 1;
					if (way === 1 && !isLastRow && isOpen(down[crossing])) next = crossing + columns;
					if (way === 3 && !isFirstRow && isOpen(down[crossing - columns])) {
						next = crossing - columns;
					}
					if (next < 0 || owners[next] === side + 1) continue;
					if (owners[next] !== 0) return 'joined';
					owners[next] = side + 1;
					queue.push(next);
				}
			}
		}
	}

	private trace(last: number, goal: number, cost: number, bound: number): SearchResult {
		const points: Point[] = [];
		let state = last;
		while (state >= 0) {
			const crossing = state >> 2;
			const column = crossing % this.columns;
			const row = (crossing - column) / this.columns;
			points.push({ x: this.xs[column] as number, y: this.ys[row] as number });
			state = this.parents[state] as number;
		}
		return { points: points.reverse(), start: -1 - state, goal, cost, bound };
	}

	private push(key: number, tie: number, state: number): void {
		if (this.heapSize === this.heapKeys.length) this.growHeap();
		const { heapKeys, heapTies, heapStates } = this;
		let index = this.heapSize++;
		while (index > 0) {
			const parent = (index - 1) >> 1;
			const parentKey = heapKeys[parent] as number;
			if (
				parentKey < key - 1e-9 ||
				(parentKey < key + 1e-9 && (heapTies[parent] as number) <= tie)
			) {
				break;
			}
			heapKeys[index] = parentKey;
			heapTies[index] = heapTies[parent] as number;
			heapStates[index] = heapStates[parent] as number;
			index = parent;
		}
		heapKeys[index] = key;
		heapTies[index] = tie;
		heapStates[index] = state;
	}

	/** Gives everything still waiting a new priority. */
	private reorder(priority: (state: number) => [key: number, tie: number]): void {
		const waiting = this.heapStates.slice(0, this.heapSize);
		this.heapSize = 0;
		for (const state of waiting) {
			const [key, tie] = priority(state);
			this.push(key, tie, state);
		}
	}

	private pop(): number {
		const { heapKeys, heapTies, heapStates } = this;
		const top = heapStates[0] as number;
		const size = --this.heapSize;
		if (size === 0) return top;
		const key = heapKeys[size] as number;
		const tie = heapTies[size] as number;
		const state = heapStates[size] as number;
		const isBefore = (a: number, tieA: number, b: number, tieB: number): boolean =>
			a < b - 1e-9 || (a < b + 1e-9 && tieA < tieB);
		let index = 0;
		while (true) {
			let child = index * 2 + 1;
			if (child >= size) break;
			if (
				child + 1 < size &&
				isBefore(
					heapKeys[child + 1] as number,
					heapTies[child + 1] as number,
					heapKeys[child] as number,
					heapTies[child] as number,
				)
			) {
				child++;
			}
			if (!isBefore(heapKeys[child] as number, heapTies[child] as number, key, tie)) break;
			heapKeys[index] = heapKeys[child] as number;
			heapTies[index] = heapTies[child] as number;
			heapStates[index] = heapStates[child] as number;
			index = child;
		}
		heapKeys[index] = key;
		heapTies[index] = tie;
		heapStates[index] = state;
		return top;
	}

	private growHeap(): void {
		const grow = <Items extends Float64Array | Int32Array>(items: Items, next: Items): Items => {
			next.set(items);
			return next;
		};
		const size = this.heapKeys.length * 2;
		this.heapKeys = grow(this.heapKeys, new Float64Array(size));
		this.heapTies = grow(this.heapTies, new Float64Array(size));
		this.heapStates = grow(this.heapStates, new Int32Array(size));
	}
}

function isOpen(cost: number | undefined): boolean {
	return cost !== undefined && cost !== Number.POSITIVE_INFINITY;
}

/** Fewest bends that take a line heading one way to a place where it must head another way. */
function fewestBends(from: number, to: Direction | null, deltaX: number, deltaY: number): number {
	const isAcross = (from & 1) === 0;
	const sign = from < 2 ? 1 : -1;
	const ahead = (isAcross ? deltaX : deltaY) * sign;
	const aside = isAcross ? deltaY : deltaX;
	if (to === null) {
		if (ahead < 0) return aside === 0 ? 3 : 2;
		return aside === 0 ? 0 : 1;
	}
	if (to === from) {
		if (ahead < 0) return 4;
		return aside === 0 ? 0 : 2;
	}
	if ((to ^ 2) === from) return aside === 0 ? 4 : 2;
	const toSign = to < 2 ? 1 : -1;
	return ahead >= 0 && aside * toSign >= 0 ? 1 : 3;
}

function lowerBound(values: readonly number[], value: number): number {
	let low = 0;
	let high = values.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if ((values[middle] as number) < value) low = middle + 1;
		else high = middle;
	}
	return low;
}

type Edge = keyof Box;

function lowerBoundBy(boxes: readonly Box[], edge: Edge, value: number): number {
	let low = 0;
	let high = boxes.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if ((boxes[middle] as Box)[edge] < value) low = middle + 1;
		else high = middle;
	}
	return low;
}

/** The edges of a box on one axis, and then on the other. */
type Edges = [near: Edge, far: Edge, crossNear: Edge, crossFar: Edge];

/** Grid lines along one axis. */
function gridLines(
	extra: readonly number[],
	bodies: readonly Box[],
	frames: readonly Solid[],
	window: Box,
	mostLines: number,
	[near, far, crossNear, crossFar]: Edges,
): number[] {
	/** Lines that must stay, because ends or narrow gaps depend on them. */
	const kept: number[] = [...extra];
	const lines: number[] = [];
	const add = (value: number, list = lines): void => {
		const at = Math.round(value * 100) / 100;
		if (at >= window[near] && at <= window[far]) list.push(at);
	};
	for (const body of bodies) {
		add(body[near] - Margin);
		add(body[far] + Margin);
	}
	for (const { rect, title } of frames) {
		for (const at of [rect[near], rect[far]]) {
			add(at - frameGap);
			add(at + frameGap);
		}
		if (title) {
			add(title[near] - frameGap);
			add(title[far] + frameGap);
		}
	}
	const apart = (window[far] - window[near]) / mostLines;
	if (apart > closeLines && lines.length > manyLines) {
		return spacedLines(lines, extra, window[near], apart);
	}
	const byStart = [...bodies].sort((a, b) => a[near] - b[near]);
	for (const a of bodies) {
		const reach = a[far] + Margin * 2;
		for (let index = lowerBoundBy(byStart, near, a[far]); index < byStart.length; index++) {
			const b = byStart[index] as Box;
			if (b[near] >= reach) break;
			if (b[near] - a[far] <= hardPad * 2) continue;
			if (a[crossNear] >= b[crossFar] + Margin * 2) continue;
			if (b[crossNear] < a[crossFar] + Margin * 2) add((a[far] + b[near]) / 2, kept);
		}
	}
	const all = [...lines, ...kept].sort((a, b) => a - b);
	if (all.length <= manyLines) return all.filter((line, index) => line !== all[index - 1]);
	const needed = new Set(kept);
	const thinned: number[] = [];
	for (const line of all) {
		const last = thinned.at(-1);
		if (last === line) continue;
		if (last === undefined || needed.has(line) || line - last >= closeLines) thinned.push(line);
	}
	return thinned;
}

/** No more than one line in each stretch of the page, besides those at the ends. */
function spacedLines(
	lines: readonly number[],
	extra: readonly number[],
	from: number,
	apart: number,
): number[] {
	const chosen = new Map<number, number>();
	for (const line of lines) {
		const stretch = Math.floor((line - from) / apart);
		const known = chosen.get(stretch);
		if (known === undefined || line < known) chosen.set(stretch, line);
	}
	return [...new Set([...chosen.values(), ...extra])].sort((a, b) => a - b);
}
