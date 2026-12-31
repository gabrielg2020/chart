import {
	type ChartEdge,
	type ChartNode,
	type Endpoint,
	nodeOuterRect,
	type Page,
	type Point,
	type Rect,
	unionRects,
} from '@chart/diagram';
import type { ElkNode } from 'elkjs/lib/elk.bundled.js';
import { runElk } from './elk.ts';
import { countFaults } from './faults.ts';
import { joinEnds } from './joinEnds.ts';
import { type ArrangeOptions, type ElkRunner, PageArranger } from './PageArranger.ts';

type Containers = ArrangeOptions['containers'];

interface Candidate {
	page: Page;
	containers: Containers;
	faults: number;
	clarity: number;
	isWellShaped: boolean;
}

export type LayoutPageOptions = Pick<ArrangeOptions, 'direction' | 'spacing'> & {
	/** For a page whose shapes were never placed: sides that lines were given were asked for. */
	keepsSides?: boolean;
};

/** Wider than this for its height, or higher for its width, and the text gets too small to read. */
const widestShape = 2.2;
const tallestShape = 1.6;
/** How much clearer another arrangement has to be to be taken instead of one nearer to the present. */
const worthMoving = 1.12;

/** Shapes and lines together, up to which there is time to try many arrangements, or a few. */
const mostToSearch = 120;
const mostToCompare = 500;
const mostRounds = 3;
/** Keeping to the rules, such as the order of a list, is worth a crossing. */
const acceptedByRules = 1;

/** The same graph always gives the same answer, so it is never worked out twice for one page. */
function rememberingRunner(): ElkRunner {
	const results = new Map<string, Promise<ElkNode>>();
	return (graph) => {
		const key = JSON.stringify(graph);
		let result = results.get(key);
		if (!result) {
			result = runElk(graph);
			results.set(key, result);
		}
		return result;
	};
}

/** Puts shapes in rows inside their containers, as if no line joined them. Quick for any page. */
export function arrangeInRows(page: Page, options: LayoutPageOptions): Promise<Page> {
	const how = { ...options, order: 'keep', containers: 'apart', ignoresLines: true } as const;
	return new PageArranger(page, how, runElk).arrange();
}

/**
 * Arranges a whole page along the flow of its lines. Containers shrink or grow around their
 * contents, groups keep their inner arrangement, and lines lose their hand-set bends and sides.
 *
 * With one locked shape everything else is arranged around it. With several, each stays where it is
 * together with the outermost container around it, and the rest is arranged clear of them.
 */
export async function arrangePage(page: Page, options: LayoutPageOptions): Promise<Page> {
	const staysAsItIs = linesBetweenLocked(page);
	const arranged = await arrangeAgain(withoutSides(page, staysAsItIs), options);
	const joined = arranged.isByRules ? arranged.page : joinLines(arranged.page);
	const finished = options.keepsSides ? withSidesOf(joined, page) : joined;
	return arePlacedAlike(finished, page) ? page : finished;

	function joinLines(from: Page): Page {
		const size = Object.keys(from.nodes).length + Object.keys(from.edges).length;
		return size <= mostToCompare ? joinEnds(from, staysAsItIs) : from;
	}
}

/** With several locked shapes, the lines between those and what is around them are left alone. */
function linesBetweenLocked(page: Page): (edge: ChartEdge) => boolean {
	const locked = Object.values(page.nodes).filter((node) => node.locked);
	if (locked.length < 2) return () => false;
	const outermost = (node: ChartNode): ChartNode => {
		const parent = node.parentId === null ? undefined : page.nodes[node.parentId];
		return parent ? outermost(parent) : node;
	};
	const still = new Set(locked.map(outermost));
	const isStill = (end: Endpoint): boolean => {
		const node = end.type === 'node' ? page.nodes[end.nodeId] : undefined;
		return node !== undefined && still.has(outermost(node));
	};
	return ({ source, target }) => isStill(source) && isStill(target);
}

/** Sides were chosen for the places that shapes had, so new places call for new sides. */
function withoutSides(page: Page, staysAsItIs: (edge: ChartEdge) => boolean): Page {
	const free = (end: Endpoint): Endpoint =>
		end.type === 'node' ? { ...end, side: 'auto', offset: null } : end;
	const edges = Object.values(page.edges).map((edge) => {
		const { source, target } = edge;
		const isLoop =
			source.type === 'node' && target.type === 'node' && source.nodeId === target.nodeId;
		if (isLoop || staysAsItIs(edge)) return edge;
		return { ...edge, source: free(source), target: free(target) };
	});
	return { ...page, edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])) };
}

function withSidesOf(page: Page, asked: Page): Page {
	const pick = (end: Endpoint, wanted: Endpoint | undefined): Endpoint =>
		wanted?.type === 'node' && wanted.side !== 'auto' ? wanted : end;
	const edges = Object.values(page.edges).map((edge) => {
		const wanted = asked.edges[edge.id];
		const source = pick(edge.source, wanted?.source);
		return { ...edge, source, target: pick(edge.target, wanted?.target) };
	});
	return { ...page, edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])) };
}

interface Arranged {
	page: Page;
	isByRules: boolean;
}

async function arrangeAgain(page: Page, options: LayoutPageOptions): Promise<Arranged> {
	const byElk = (found: Page): Arranged => ({ page: found, isByRules: false });
	const run = rememberingRunner();
	const keep = (from: Page, containers: Containers): Promise<Page> =>
		new PageArranger(from, { ...options, order: 'keep', containers }, run).arrange();
	/** Keeping the order afterwards gives a page that is given back when it is arranged again. */
	const reorder = async (order: 'free' | number, containers: Containers): Promise<Page> =>
		keep(
			await new PageArranger(page, { ...options, order, containers }, run).arrange(),
			containers,
		);
	/** Now and then rounding moves a shape or two once more, which had better happen now. */
	const settle = async (from: Page, containers: Containers): Promise<Page> => {
		let settled = from;
		for (let round = 0; round < mostRounds; round += 1) {
			const next = await keep(settled, containers);
			if (arePlacedAlike(next, settled)) break;
			settled = next;
		}
		return settled;
	};
	const judge = (candidate: Page, containers: Containers): Candidate => ({
		page: candidate,
		containers,
		faults: countFaults(candidate),
		clarity: Math.min(1, readableSize(candidate, options)),
		isWellShaped: isWellShaped(candidate, options),
	});

	const size = Object.keys(page.nodes).length + Object.keys(page.edges).length;
	const afresh = new Map<Containers, Candidate[]>();
	const startAfresh = async (containers: Containers): Promise<Candidate[]> => {
		const known = afresh.get(containers);
		if (known) return known;
		const found: Candidate[] = [];
		for (let start = 1; start <= (size > mostToSearch ? 1 : 3); start += 1) {
			found.push(judge(await reorder(start, containers), containers));
		}
		afresh.set(containers, found);
		return found;
	};

	if (size <= mostToSearch) {
		const byRules = await arrangeByRules(page, options, run);
		// Compared only with what does not depend on the present places, or the choice could change
		// when the same page is arranged again.
		if (byRules) {
			const others = await startAfresh('together');
			const fewest = Math.min(...others.map(({ faults }) => faults));
			if (countFaults(byRules) <= fewest + acceptedByRules) {
				return { page: byRules, isByRules: true };
			}
		}
	}
	const together = await keep(page, 'together');
	if (size > mostToCompare) {
		if (arePlacedAlike(together, page)) return byElk(page);
		return byElk(await settle(await reorder('free', 'together'), 'together'));
	}

	const kept = new Map<Containers, Page>([['together', together]]);
	for (const containers of otherWays(page)) kept.set(containers, await keep(page, containers));
	const ways = [...kept.keys()];

	const isWorthTrying = (containers: Containers, best: Candidate): boolean =>
		!best.isWellShaped || (containers === 'apart' && best.faults > 0 && size <= mostToSearch);

	if ([...kept.values()].some((other) => arePlacedAlike(other, page))) {
		// Arranged already, so it stays unless a fresh start gives its lines fewer faults. What is
		// returned below never does worse than those, or the page would change every time.
		const present = judge(page, 'together');
		if (present.faults === 0) return byElk(page);
		const others: Candidate[] = [];
		for (const containers of ways) {
			if (containers !== 'together' && !isWorthTrying(containers, present)) continue;
			others.push(...(await startAfresh(containers)));
		}
		if (present.faults <= acceptableFaults(others)) return byElk(page);
	}

	const candidates: Candidate[] = [];
	for (const containers of ways) {
		if (candidates.length > 0 && !isWorthTrying(containers, pickBest(candidates))) continue;
		candidates.push(judge(kept.get(containers) as Page, containers));
		candidates.push(judge(await reorder('free', containers), containers));
		candidates.push(...(await startAfresh(containers)));
	}
	const best = pickBest(candidates);
	return byElk(await settle(best.page, best.containers));
}

/** Null when the page is no simple flow, or has parts that are none. */
async function arrangeByRules(
	page: Page,
	options: LayoutPageOptions,
	run: ElkRunner,
): Promise<Page | null> {
	const how = { ...options, order: 1, containers: 'together', followsRules: true } as const;
	const arranger = new PageArranger(page, how, run);
	const arranged = await arranger.arrange();
	return arranger.hasFollowedRules ? arranged : null;
}

/** One more fault among many is not worth a page that is harder to read. */
function acceptableFaults(candidates: readonly Candidate[]): number {
	const fewest = Math.min(...candidates.map(({ faults }) => faults));
	return fewest + Math.floor(fewest / 20);
}

/** The one with the fewest faults, and of several such the first that is about as clear as any. */
function pickBest(candidates: readonly Candidate[]): Candidate {
	const most = acceptableFaults(candidates);
	return candidates
		.filter(({ faults }) => faults <= most)
		.reduce((best, other) => (other.clarity > best.clarity * worthMoving ? other : best));
}

/**
 * Turning the insides of containers is only offered when several stand side by side. With a single
 * one around everything, hardly a line would still run the way that was asked for.
 */
function otherWays(page: Page): Containers[] {
	const parents = new Set(Object.values(page.nodes).map((node) => node.parentId));
	const outer = Object.values(page.nodes).filter(
		(node) => node.parentId === null && parents.has(node.id),
	);
	if (outer.length === 0) return [];
	return outer.length === 1 ? ['apart'] : ['apart', 'across'];
}

function shapeOf(page: Page): Rect {
	const rects = Object.values(page.nodes).map(nodeOuterRect);
	return unionRects(rects) ?? { x: 0, y: 0, width: 1, height: 1 };
}

function isSideways({ direction }: LayoutPageOptions): boolean {
	return direction === 'right' || direction === 'left';
}

function isWellShaped(page: Page, options: LayoutPageOptions): boolean {
	const { width, height } = shapeOf(page);
	if (readableSize(page, options) >= 1) return true;
	return isSideways(options) ? width <= height * widestShape : height <= width * tallestShape;
}

/** How large the page can be shown in a window of a pleasant shape, compared with other pages. */
function readableSize(page: Page, options: LayoutPageOptions): number {
	const { width, height } = shapeOf(page);
	const [windowWidth, windowHeight] = isSideways(options) ? [1900, 1000] : [1000, 1300];
	return Math.min(windowWidth / width, windowHeight / height);
}

function arePlacedAlike(a: Page, b: Page): boolean {
	return (
		Object.values(a.nodes).every((node) => {
			const other = b.nodes[node.id];
			return other && isNear(node, other) && isNear(sizeAsPoint(node), sizeAsPoint(other));
		}) &&
		Object.values(a.edges).every((edge) => {
			const other = b.edges[edge.id];
			if (!other || withoutPoints(edge) !== withoutPoints(other)) return false;
			const points = pointsOf(other);
			return pointsOf(edge).every((point, index) => isNear(point, points[index] as Point));
		})
	);
}

/** Rounding may cost half a unit for a shape and another for what it is in. Nobody sees either. */
function isNear(a: Point, b: Point): boolean {
	return Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1;
}

function sizeAsPoint({ width, height }: ChartNode): Point {
	return { x: width, y: height };
}

function pointsOf({ source, target, waypoints }: ChartEdge): Point[] {
	return [source, target, ...waypoints].filter((point) => 'x' in point);
}

function withoutPoints({ source, target, waypoints, ...rest }: ChartEdge): string {
	const ends = [source, target].map((end) => (end.type === 'point' ? null : end));
	return JSON.stringify([rest, ends, waypoints.length]);
}
