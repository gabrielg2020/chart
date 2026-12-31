import { getShape } from '@chart/catalogue';
import type { LayoutDirection } from '@chart/contract';
import {
	type ChartEdge,
	type ChartNode,
	ContainerHeaderSize,
	descendantIds,
	type Endpoint,
	edgeTextSize,
	type Id,
	inflateRect,
	LineHeight,
	type Marker,
	measureText,
	nodeOuterRect,
	nodeRect,
	nodeTextLayout,
	type Page,
	type Point,
	type Rect,
	rectCentre,
	rectContainsPoint,
	rectsOverlap,
	unionRects,
} from '@chart/diagram';
import type { ElkExtendedEdge, ElkNode, ElkPort } from 'elkjs/lib/elk.bundled.js';
import { type Extent, placeSpots } from './flowPlaces.ts';
import {
	areLists,
	arePairs,
	type FlowLink,
	type FlowPlan,
	type FlowSide,
	type PlannedEnd,
	planFlow,
	planLanes,
	planStages,
} from './flowPlan.ts';
import {
	type Box,
	components,
	type Item,
	type Link,
	outermost,
	pathTo,
	readingOrder,
	type Size,
} from './items.ts';
import { backwardLinks, neededTurns } from './loops.ts';
import { gridItems, lineUpItems, shelveBoxes, shiftPlaces, stackBoxes } from './packing.ts';

export interface ArrangeOptions {
	direction: LayoutDirection;
	spacing: 'compact' | 'normal' | 'roomy';
	/**
	 * `keep` leaves siblings in the order they have now. `free` moves them so that fewer lines
	 * cross, and only breaks ties by that order. A number does so too, but starts from a random
	 * order of its own, which comes out the same wherever joined shapes are now.
	 */
	order: 'keep' | 'free' | number;
	/**
	 * `together` lines shapes up across the edges of containers. The others arrange each container
	 * by itself, with its lines running the same way as the page or, for `across`, the other way.
	 */
	containers: 'together' | 'apart' | 'across';
	/** Puts everything in rows, as if no line joined anything. Quick, whatever the size. */
	ignoresLines?: boolean;
	/** Places simple flows by plain rules, such as a straight main path, instead of through ELK. */
	followsRules?: boolean;
	/** Nothing has a place yet, so what is listed first says more than where things are. */
	isNew?: boolean;
}

export type ElkRunner = (graph: ElkNode) => Promise<ElkNode>;

interface Flow {
	elk: 'RIGHT' | 'DOWN' | 'LEFT' | 'UP';
	out: 'NORTH' | 'EAST' | 'SOUTH' | 'WEST';
	in: 'NORTH' | 'EAST' | 'SOUTH' | 'WEST';
	isSideways: boolean;
	isReversed: boolean;
}

interface Level {
	/** Members joined to something further out, so they are arranged together with it. */
	linked: Item[];
	/** The rest, in a strip above and one below. */
	above: Box | null;
	below: Box | null;
}

/** Where a line leads that leaves the container of the item it belongs to. */
interface WayOut {
	/** The same for every line that leaves the same shape outside, or arrives at it. */
	key: string;
	/** The level that both ends are in, whose flow the line follows. */
	level: Item | null;
}

/** Shapes at the same distance along the flow. */
interface Layer {
	start: number;
	end: number;
	members: { item: Item; start: number; length: number }[];
}

const flows: Record<LayoutDirection, Flow> = {
	right: { elk: 'RIGHT', out: 'EAST', in: 'WEST', isSideways: true, isReversed: false },
	left: { elk: 'LEFT', out: 'WEST', in: 'EAST', isSideways: true, isReversed: true },
	down: { elk: 'DOWN', out: 'SOUTH', in: 'NORTH', isSideways: false, isReversed: false },
	up: { elk: 'UP', out: 'NORTH', in: 'SOUTH', isSideways: false, isReversed: true },
};
const acrossFlow: Record<LayoutDirection, LayoutDirection> = {
	right: 'down',
	left: 'down',
	down: 'right',
	up: 'right',
};

const spacings = {
	compact: { layers: 32, siblings: 28, lines: 12, padding: 20 },
	normal: { layers: 44, siblings: 40, lines: 16, padding: 28 },
	roomy: { layers: 84, siblings: 72, lines: 26, padding: 44 },
} as const;

/** Between the shapes of a flow that is placed by rules. */
const flowGaps = {
	compact: { steps: 52, lanes: 20, line: 36 },
	normal: { steps: 72, lanes: 28, line: 48 },
	roomy: { steps: 112, lanes: 56, line: 72 },
} as const;

type Side = Exclude<Extract<Endpoint, { type: 'node' }>['side'], 'auto'>;

const sidesAlong: Record<LayoutDirection, Record<FlowSide, Side>> = {
	right: { ahead: 'right', behind: 'left', before: 'top', after: 'bottom' },
	left: { ahead: 'left', behind: 'right', before: 'top', after: 'bottom' },
	down: { ahead: 'bottom', behind: 'top', before: 'left', after: 'right' },
	up: { ahead: 'top', behind: 'bottom', before: 'left', after: 'right' },
};

const arrowheads: ReadonlySet<Marker> = new Set(['arrow', 'open-arrow', 'triangle']);

const widestTitle = 420;
const horizontalLaneHeader = 112;
/** Line left to see on both sides of a text together, with room for the arrow. */
const lineBesideText = 48;
const lineAboveText = 40;
const clearOfText = 16;
const widestTextRoom = 420;
/** What each line takes up that turns in the gap between two layers, beside others that do. */
const trackWidth = 14;
const clearOfTracks = 14;
const mostTracks = 12;
/** Shapes in one step that still go in a single line. More of them make a container too long. */
const mostSideBySideInStep = 6;

/** Arranges one page once. What it leaves behind belongs to that one run. */
export class PageArranger {
	readonly #nodesByParent = new Map<Id | null, ChartNode[]>();
	readonly #itemOfNode = new Map<Id, Item>();
	/** Keyed by the item whose members they join, or null for the page itself. */
	readonly #links = new Map<Item | null, Link[]>();
	/** Those that a line joins to something outside the container they are in. */
	readonly #reachingOut = new Set<Item>();
	readonly #waysOut = new Map<Item, WayOut[]>();
	readonly #turned = new Set<Link>();
	readonly #ranks = new Map<Item, number>();
	/** Extra width for shapes whose lines carry text side by side. */
	readonly #textRoom = new Map<Item, number>();
	readonly #sizes = new Map<Item, Size>();
	/** Place of an item inside its parent, or on the page. */
	readonly #places = new Map<Item, Point>();
	/** Where the lines placed by rules meet their shapes, for the source and the target. */
	readonly #ends = new Map<Id, Pick<ChartEdge, 'source' | 'target'>>();
	#isTooTangled = false;
	readonly #gaps: (typeof spacings)[ArrangeOptions['spacing']];

	constructor(
		private readonly page: Page,
		private readonly options: ArrangeOptions,
		private readonly runElk: ElkRunner,
	) {
		this.#gaps = spacings[options.spacing];
	}

	async arrange(): Promise<Page> {
		for (const node of Object.values(this.page.nodes)) {
			const parentId = node.parentId !== null && this.#has(node.parentId) ? node.parentId : null;
			const siblings = this.#nodesByParent.get(parentId);
			if (siblings) siblings.push(node);
			else this.#nodesByParent.set(parentId, [node]);
		}
		const roots = this.#itemsIn(null, null);
		const locked = [...new Set(this.#itemOfNode.values())].filter((item) => item.isLocked);
		const fixed = locked.length > 1 ? new Set(locked.map(outermost)) : new Set<Item>();
		const moving = roots.filter((item) => !fixed.has(item));
		if (moving.length === 0) return this.page;

		this.#readLinks(fixed);
		for (const [level, links] of this.#links) {
			this.#breakCycles(level?.children ?? moving, links);
			if (!this.#flowIn(level).isSideways) this.#makeRoomForText(links);
		}
		const { above, below } = await this.#arrangeLevel(moving, null);
		const whole = this.#stack([above, below]);
		for (const { item, at } of whole?.places ?? []) this.#places.set(item, at);
		return this.#withPlaces(moving, fixed, locked.length === 1 ? (locked[0] as Item) : null);
	}

	/** Whether rules were enough to place everything that lines join. */
	get hasFollowedRules(): boolean {
		return this.#ends.size > 0 && !this.#isTooTangled;
	}

	#startsAfresh(): boolean {
		return typeof this.options.order === 'number';
	}

	#has(id: Id): boolean {
		return Object.hasOwn(this.page.nodes, id);
	}

	#node(id: Id): ChartNode {
		return this.page.nodes[id] as ChartNode;
	}

	#flowIn(level: Item | null): Flow {
		const { direction, containers } = this.options;
		const isTurned = level !== null && containers === 'across';
		return flows[isTurned ? acrossFlow[direction] : direction];
	}

	// Reading the page

	#itemsIn(parentId: Id | null, parent: Item | null): Item[] {
		const nodes = this.#nodesByParent.get(parentId) ?? [];
		const groups = new Map<Id, ChartNode[]>();
		for (const node of nodes) {
			if (node.groupId === null) continue;
			const group = groups.get(node.groupId);
			if (group) group.push(node);
			else groups.set(node.groupId, [node]);
		}
		const done = new Set<Id>();
		return nodes.flatMap((node) => {
			if (done.has(node.id)) return [];
			const group = node.groupId === null ? [] : (groups.get(node.groupId) ?? []);
			if (group.length > 1 && !isPiledUp(group)) {
				for (const member of group) done.add(member.id);
				return this.#solidItem(group, parent);
			}
			const contents = this.#nodesByParent.get(node.id) ?? [];
			if (contents.length === 0 || node.locked) return this.#solidItem([node], parent);
			const item: Item = {
				id: node.id,
				parent,
				nodeIds: [node.id],
				rect: nodeRect(node),
				children: null,
				isLocked: false,
			};
			this.#itemOfNode.set(node.id, item);
			item.children = this.#itemsIn(node.id, item);
			return item;
		});
	}

	#solidItem(nodes: ChartNode[], parent: Item | null): Item {
		const ids = nodes.map((node) => node.id);
		const nodeIds = [...ids, ...descendantIds(this.page, ids)];
		const item: Item = {
			id: ids[0] as Id,
			parent,
			nodeIds,
			rect: unionRects(nodeIds.map((id) => nodeOuterRect(this.#node(id)))) as Rect,
			children: null,
			isLocked: nodes.some((node) => node.locked),
		};
		for (const id of nodeIds) this.#itemOfNode.set(id, item);
		return item;
	}

	#readLinks(fixed: ReadonlySet<Item>): void {
		if (this.options.ignoresLines) return;
		for (const edge of Object.values(this.page.edges)) {
			if (edge.source.type !== 'node' || edge.target.type !== 'node') continue;
			// The flow goes the way the arrow points, even when that is at the start of the line.
			const isDrawnBack = arrowheads.has(edge.startMarker) && edge.endMarker === 'none';
			const [first, last] = isDrawnBack ? [edge.target, edge.source] : [edge.source, edge.target];
			const from = this.#itemOfNode.get(first.nodeId);
			const to = this.#itemOfNode.get(last.nodeId);
			if (!from || !to || fixed.has(outermost(from)) || fixed.has(outermost(to))) continue;
			const fromPath = pathTo(from);
			const toPath = pathTo(to);
			const depth = fromPath.findIndex((item, index) => item !== toPath[index]);
			const [fromMember, toMember] = [fromPath[depth], toPath[depth]];
			// A line between a container and something in it says nothing about where either goes.
			if (!fromMember || !toMember) continue;
			for (const item of [...fromPath.slice(depth + 1), ...toPath.slice(depth + 1)]) {
				this.#reachingOut.add(item);
			}
			const level = fromMember.parent;
			if (from !== fromMember) this.#addWayOut(from, { key: `to ${last.nodeId}`, level });
			if (to !== toMember) this.#addWayOut(to, { key: `from ${first.nodeId}`, level });
			const link: Link = {
				edge,
				from,
				to,
				fromNode: first.nodeId,
				toNode: last.nodeId,
				fromMember,
				toMember,
			};
			const links = this.#links.get(fromMember.parent);
			if (links) links.push(link);
			else this.#links.set(fromMember.parent, [link]);
		}
	}

	#addWayOut(item: Item, way: WayOut): void {
		const ways = this.#waysOut.get(item);
		if (ways) ways.push(way);
		else this.#waysOut.set(item, [way]);
	}

	/** Position along the flow, growing in the direction of the arrows. */
	#progress(item: Item): number {
		const { isSideways, isReversed } = this.#flowIn(item.parent);
		const { x, y } = rectCentre(item.rect);
		return (isSideways ? x : y) * (isReversed ? -1 : 1);
	}

	#isForward({ fromMember, toMember }: Link): boolean {
		const { isSideways, isReversed } = this.#flowIn(fromMember.parent);
		const [first, last] = isReversed ? [toMember, fromMember] : [fromMember, toMember];
		const { x, y, width, height } = first.rect;
		return isSideways ? x + width <= last.rect.x : y + height <= last.rect.y;
	}

	/**
	 * Picks the lines that have to run against the flow. When the page already flows with as few of
	 * them, those are kept, so that arranging a page again does not turn its loops around.
	 */
	#breakCycles(members: readonly Item[], links: readonly Link[]): void {
		const byStructure = new Set(backwardLinks(members, links));
		if (byStructure.size === 0) return;
		const byPlace = new Set(links.filter((link) => !this.#isForward(link)));
		const goesByPlace = !this.#startsAfresh() && byPlace.size <= byStructure.size;
		const chosen = goesByPlace ? byPlace : byStructure;
		for (const link of neededTurns(links, chosen)) this.#turned.add(link);
	}

	/** Where lines run up and down, texts on neighbouring ones need their shapes further apart. */
	#makeRoomForText(links: readonly Link[]): void {
		const ends = links.map((link) => {
			const isTurned = this.#turned.has(link);
			return {
				first: isTurned ? link.to : link.from,
				last: isTurned ? link.from : link.to,
				width: edgeTextSize(link.edge).width,
			};
		});
		const leaving = new Map<Item, number>();
		const arriving = new Map<Item, number>();
		for (const { first, last } of ends) {
			leaving.set(first, (leaving.get(first) ?? 0) + 1);
			arriving.set(last, (arriving.get(last) ?? 0) + 1);
		}
		const above = new Map<Item, number>();
		const below = new Map<Item, number>();
		for (const { first, last, width } of ends) {
			if (width === 0) continue;
			const isFanOut = (leaving.get(first) ?? 0) >= (arriving.get(last) ?? 0);
			const [room, item] = isFanOut ? [above, last] : [below, first];
			room.set(item, (room.get(item) ?? 0) + width + clearOfText);
		}
		for (const item of [...above.keys(), ...below.keys()]) {
			const room = Math.max(above.get(item) ?? 0, below.get(item) ?? 0);
			this.#textRoom.set(item, Math.min(widestTextRoom, Math.ceil(room)));
		}
	}

	// Arranging

	/** Siblings in the order they have across the flow now. */
	#inOrder(items: readonly Item[]): Item[] {
		const { isSideways } = this.#flowIn(items[0]?.parent ?? null);
		const across = (item: Item): number => {
			const { x, y } = rectCentre(item.rect);
			return isSideways ? y : x;
		};
		return [...items].sort(
			(a, b) => across(a) - across(b) || this.#progress(a) - this.#progress(b),
		);
	}

	/**
	 * The order to hand siblings to ELK in. When theirs has to be kept, ELK goes by the place noted
	 * for each, and everything else about the graph has to stay the same from one time to the next.
	 */
	#order(items: readonly Item[]): Item[] {
		if (this.#startsAfresh()) return [...items];
		const inOrder = this.#inOrder(items);
		if (this.options.order === 'free') return inOrder;
		for (const [index, item] of inOrder.entries()) this.#ranks.set(item, index);
		return [...items];
	}

	#stack(boxes: readonly (Box | null)[]): Box | null {
		return stackBoxes(boxes, this.#gaps.siblings);
	}

	async #arrangeLevel(members: readonly Item[], level: Item | null): Promise<Level> {
		const linked: Item[] = [];
		const loose: Item[] = [];
		const parts: { items: Item[]; rect: Rect }[] = [];
		const together = this.options.containers === 'together' ? this.#reachingOut : new Set<Item>();
		for (const items of this.#setsOf(members, level, together)) {
			const [first] = items as [Item];
			if (
				this.options.followsRules &&
				items.length > 1 &&
				items.some((item) => together.has(item))
			) {
				this.#isTooTangled = true;
			}
			if (items.some((item) => together.has(item))) linked.push(...items);
			else if (items.length === 1 && !first.children) loose.push(first);
			else parts.push({ items, rect: unionRects(items.map((item) => item.rect)) as Rect });
		}
		const notes = new Set(loose.filter((item) => this.#isText(item)));
		const lanes = this.options.followsRules
			? this.#arrangeLanes(members.filter((item) => !notes.has(item)))
			: null;
		const boxes: Box[] = [];
		for (const { items } of lanes ? [] : this.#inReadingOrder(parts, ({ items }) => items)) {
			boxes.push(await this.#arrangeTogether(items));
		}

		// A title or a note above everything else stays above it.
		const joined = loose.filter((item) => this.#startsAfresh() && this.#reachingOut.has(item));
		const others = [...linked, ...parts.flatMap(({ items }) => items)];
		const top = Math.min(...[...others, ...joined].map((item) => item.rect.y));
		const firstOther = members.findIndex((item) => !notes.has(item));
		const isHeading = (item: Item): boolean => {
			if (others.length + joined.length === 0) return false;
			if (this.options.isNew && notes.has(item)) return members.indexOf(item) < firstOther;
			return item.rect.y + item.rect.height <= top;
		};
		const gap = Math.round(this.#gaps.siblings * 1.25);
		if (lanes) {
			return {
				linked: [],
				above: this.#packLoose([...notes].filter(isHeading)),
				below: this.#stack([lanes, this.#packLoose([...notes].filter((n) => !isHeading(n)))]),
			};
		}
		return {
			linked: this.#order(linked),
			above: this.#packLoose(loose.filter(isHeading)),
			below: this.#stack([
				shelveBoxes(boxes, gap),
				this.#packLoose(loose.filter((item) => !isHeading(item))),
			]),
		};
	}

	/** Pairs in the same two lists belong together, even where no line joins them to the others. */
	#setsOf(members: readonly Item[], level: Item | null, together: ReadonlySet<Item>): Item[][] {
		const sets = components(members, this.#links.get(level) ?? [], together);
		if (!this.options.followsRules) return sets;
		const linksOf = (items: readonly Item[]): FlowLink[] =>
			flowLinks(this.#linksAmong(items, level));
		const isPart = (items: readonly Item[]): boolean =>
			items.length > 1 && items.every((item) => !item.children) && arePairs(linksOf(items));
		const parts = sets.filter(isPart);
		if (parts.length < 2 || !parts.some((items) => areLists(linksOf(items)))) return sets;
		const all = new Set(parts.flat());
		return [members.filter((item) => all.has(item)), ...sets.filter((items) => !isPart(items))];
	}

	/**
	 * Shapes that come from one shape outside, or lead to one, belong to the same step. They go side
	 * by side across the flow, because in rows and columns they would read as a sequence.
	 */
	#packLoose(items: readonly Item[]): Box | null {
		const gap = this.#gaps.siblings;
		const left = new Set(this.#inReadingOrder(items, (item) => [item]));
		const steps: Box[] = [];
		for (const item of left) {
			const step = this.#largestStep(item, left);
			if (!step) continue;
			for (const member of step.members) left.delete(member);
			steps.push(lineUpItems(step.members, gap, step.isSideways ? 'column' : 'row'));
		}
		return this.#stack([...steps, gridItems([...left], gap)]);
	}

	#largestStep(
		item: Item,
		others: ReadonlySet<Item>,
	): { members: Item[]; isSideways: boolean } | null {
		const steps = (this.#waysOut.get(item) ?? []).map(({ key, level }) => ({
			members: [...others].filter((other) =>
				this.#waysOut.get(other)?.some((way) => way.key === key),
			),
			isSideways: this.#flowIn(level).isSideways,
		}));
		const fitting = steps.filter(
			({ members }) => members.length > 1 && members.length <= mostSideBySideInStep,
		);
		return fitting.sort((a, b) => b.members.length - a.members.length)[0] ?? null;
	}

	/**
	 * Where a shape with lines to the outside is now depends on how containers were arranged the
	 * last time, so a fresh start leaves that out of account.
	 */
	#inReadingOrder<T extends { rect: Rect }>(
		parts: readonly T[],
		itemsOf: (part: T) => readonly Item[],
	): T[] {
		if (!this.#startsAfresh()) return readingOrder(parts);
		const reachesOut = (part: T): boolean =>
			itemsOf(part).some((item) => this.#reachingOut.has(item));
		const separate = parts.filter((part) => !reachesOut(part));
		return [...parts.filter(reachesOut), ...readingOrder(separate)];
	}

	/** Arranges items that lines join to each other and to nothing else. */
	async #arrangeTogether(items: readonly Item[]): Promise<Box> {
		if (this.options.followsRules && items.length > 1) {
			const box = this.#arrangeByRules(items);
			if (box) return box;
			this.#isTooTangled = true;
		}
		const links: Link[] = [];
		const nodes = new Map<Item, ElkNode>();
		const strips = new Map<Item, Level>();
		const ordered = this.#order(items);
		const children: ElkNode[] = [];
		for (const item of ordered) children.push(await this.#elkNode(item, nodes, links, strips));
		const level = items[0]?.parent ?? null;
		links.push(...this.#linksAmong(items, level));

		if (links.length === 0 && children.length === 1) {
			const [item] = ordered as [Item];
			return { ...this.#sizeOf(item), places: [{ item, at: { x: 0, y: 0 } }] };
		}
		const order = new Map([...nodes.keys()].map((item, index) => [item, index]));
		const rank = (item: Item): number => order.get(item) ?? 0;
		links.sort((a, b) => rank(a.from) - rank(b.from) || rank(a.to) - rank(b.to));
		const graph: ElkNode = {
			// With a space, which no id of a shape has.
			id: 'whole page',
			children,
			edges: links.map((link, index) => this.#elkEdge(link, index, nodes)),
			layoutOptions: {
				...this.#elkOptions(level),
				'elk.padding': '[top=0,left=0,bottom=0,right=0]',
				// ELK refuses this inside containers, which is why their order is settled by `keep`.
				...(this.options.order === 'free'
					? { 'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES' }
					: {}),
				...(this.#startsAfresh() ? { 'elk.randomSeed': `${this.options.order}` } : {}),
			},
		};
		const found = placesById(await this.runElk(graph));
		// From the inside out, because what is inside decides how large a container is.
		for (const [item, strip] of [...strips].reverse()) this.#readContainer(item, strip, found);
		this.#settleLayers(ordered, level, found);

		// Only the shapes count, not the room ELK leaves for its own lines, or diagrams side by side
		// would not line up and could change places the next time.
		const places = ordered.map((item) => ({ item, at: this.#placeOf(item) }));
		const { x, y, width, height } = unionRects(
			places.map(({ item, at }) => {
				const size = this.#sizeOf(item);
				return { ...at, width: size.width, height: size.height };
			}),
		) as Rect;
		return { width, height, places: shiftPlaces(places, { x: -x, y: -y }) };
	}

	#arrangeByRules(items: readonly Item[]): Box | null {
		const level = items[0]?.parent ?? null;
		if (items.some((item) => item.children)) return this.#arrangeStages(items);
		const links = this.#linksAmong(items, level);
		const plan = planFlow({
			ids: items.map(({ id }) => id),
			links: flowLinks(links),
			isDown: !this.#flowIn(level).isSideways,
		});
		if (!plan) return null;
		const direction = this.#directionIn(level);
		const middles = this.#middles(items, plan, links, direction);
		this.#noteEnds(plan, links, direction);
		return this.#boxAround(items, middles);
	}

	#directionIn(level: Item | null): LayoutDirection {
		const { direction, containers } = this.options;
		return level !== null && containers === 'across' ? acrossFlow[direction] : direction;
	}

	/** Lanes are as long as each other and lie side by side, with the steps running along them. */
	#arrangeLanes(members: readonly Item[]): Box | null {
		const frames = new Set(members.map((item) => this.#frameOf(item)));
		const [frame] = frames;
		if (members.length < 2 || frames.size > 1) return null;
		if (frame !== 'swimlane-horizontal' && frame !== 'swimlane-vertical') return null;
		const found = this.#framed(members);
		if (!found || found.links.length === 0) return null;
		const { items, links, frames: contents } = found;
		const isFlat = frame === 'swimlane-horizontal';
		const { direction } = this.options;
		const isReversed = direction === 'left' || direction === 'up';
		const way: LayoutDirection = isFlat
			? isReversed
				? 'left'
				: 'right'
			: isReversed
				? 'up'
				: 'down';
		const plan = planLanes({
			ids: items.map(({ id }) => id),
			links: flowLinks(links),
			frames: contents,
		});
		const middles = this.#middles(items, plan, links, way, 'lanes');
		const inner = this.#boxAround(items, middles);
		const box: Box = { width: 0, height: 0, places: [] };
		const laneOf = new Map(items.map((item) => [item.id, item.parent]));
		const withReturns = new Set(
			plan.links
				.filter(({ leaves, arrives }) => leaves.side === 'before' && arrives.side === 'before')
				.map(({ from }) => laneOf.get(from)),
		);
		for (const lane of members) {
			const padding = { ...this.#padding(lane) };
			if (withReturns.has(lane)) {
				padding[isFlat ? 'top' : 'left'] += flowGaps[this.options.spacing].line / 2;
			}
			const least = this.#leastSize(lane);
			const places = inner.places.filter(({ item }) => item.parent === lane);
			const [low, high] = this.#span(places, isFlat ? 'y' : 'x');
			const content = isFlat
				? { width: inner.width, height: high - low }
				: { width: high - low, height: inner.height };
			const size = {
				width: Math.max(least.width, content.width + padding.left + padding.right),
				height: Math.max(least.height, content.height + padding.top + padding.bottom),
			};
			this.#sizes.set(lane, size);
			const slack = isFlat ? size.height - content.height : size.width - content.width;
			const start = isFlat ? padding.top : padding.left;
			const spare =
				(slack - (isFlat ? padding.top + padding.bottom : padding.left + padding.right)) / 2;
			for (const { item, at } of places) {
				this.#places.set(
					item,
					isFlat
						? { x: padding.left + at.x, y: start + spare + at.y - low }
						: { x: start + spare + at.x - low, y: padding.top + at.y },
				);
			}
			box.places.push({
				item: lane,
				at: isFlat ? { x: 0, y: box.height } : { x: box.width, y: 0 },
			});
			if (isFlat) box.height += size.height;
			else box.width += size.width;
			if (isFlat) box.width = Math.max(box.width, size.width);
			else box.height = Math.max(box.height, size.height);
		}
		for (const lane of members) {
			// An empty lane is made as long as the others too.
			lane.children ??= [];
			const size = this.#sizeOf(lane);
			this.#sizes.set(
				lane,
				isFlat ? { ...size, width: box.width } : { ...size, height: box.height },
			);
		}
		this.#noteEnds(plan, links, way);
		return box;
	}

	/** Containers that lead from one to the next, with the rows in them level. */
	#arrangeStages(stages: readonly Item[]): Box | null {
		const level = stages[0]?.parent ?? null;
		if (!this.#flowIn(level).isSideways) return null;
		if (stages.some((stage) => !stage.children)) return null;
		const found = this.#framed(stages);
		if (!found) return null;
		const { items, links, frames } = found;
		const plan = planStages({ ids: items.map(({ id }) => id), links: flowLinks(links), frames });
		if (!plan) return null;
		const direction = this.#directionIn(level);
		const inner = this.#boxAround(items, this.#middles(items, plan, links, direction, 'stages'));
		const box: Box = { width: 0, height: 0, places: [] };
		const rects = stages.map((stage) => {
			const padding = this.#padding(stage);
			const least = this.#leastSize(stage);
			const places = inner.places.filter(({ item }) => item.parent === stage);
			const [left, right] = this.#span(places, 'x');
			const [, bottom] = this.#span(places, 'y');
			const width = Math.max(least.width, right - left + padding.left + padding.right);
			const spare = (width - (right - left) - padding.left - padding.right) / 2;
			const height = Math.max(least.height, bottom + padding.top + padding.bottom);
			this.#sizes.set(stage, { width, height });
			const start = left - padding.left - spare;
			for (const { item, at } of places) {
				this.#places.set(item, { x: at.x - start, y: at.y + padding.top });
			}
			return { stage, start, width, height };
		});
		const start = Math.min(...rects.map((rect) => rect.start));
		for (const rect of rects) {
			box.places.push({ item: rect.stage, at: { x: rect.start - start, y: 0 } });
			box.width = Math.max(box.width, rect.start - start + rect.width);
			box.height = Math.max(box.height, rect.height);
		}
		this.#noteEnds(plan, links, direction);
		return box;
	}

	/** What containers hold and the lines among all of it, unless there is more to it than that. */
	#framed(containers: readonly Item[]): { items: Item[]; links: Link[]; frames: Id[][] } | null {
		const items = containers.flatMap((container) => container.children ?? []);
		if (items.some((item) => item.children)) return null;
		const level = containers[0]?.parent ?? null;
		const links = [
			...this.#linksAmong(containers, level),
			...containers.flatMap((container) => this.#links.get(container) ?? []),
		];
		const known = new Set(items);
		if (links.some(({ from, to }) => !known.has(from) || !known.has(to))) return null;
		const frames = containers.map(({ children }) => (children ?? []).map(({ id }) => id));
		return { items, links, frames };
	}

	#isText(item: Item): boolean {
		if (item.isLocked || item.nodeIds.length > 1 || this.#reachingOut.has(item)) return false;
		return this.#node(item.id).shape === 'general.text';
	}

	#frameOf(item: Item): string | null {
		if (item.isLocked || item.nodeIds.length > 1) return null;
		const shape = getShape(this.#node(item.id).shape);
		return shape.kind === 'container' ? shape.frame : null;
	}

	#span(places: Box['places'], axis: 'x' | 'y'): [number, number] {
		if (places.length === 0) return [0, 0];
		const size = axis === 'x' ? 'width' : 'height';
		const ends = places.map(({ item, at }) => [at[axis], at[axis] + item.rect[size]] as const);
		return [Math.min(...ends.map(([low]) => low)), Math.max(...ends.map(([, high]) => high))];
	}

	/** The middle of the picture of an item, measured from where the item starts. */
	#middleOf(item: Item): Point {
		const [id] = item.nodeIds as [Id];
		const rect = item.nodeIds.length === 1 ? nodeRect(this.#node(id)) : item.rect;
		const { x, y } = rectCentre(rect);
		return { x: x - item.rect.x, y: y - item.rect.y };
	}

	#middles(
		items: readonly Item[],
		plan: FlowPlan,
		links: readonly Link[],
		direction: LayoutDirection,
		frames: 'lanes' | 'stages' | null = null,
	): Map<Id, Point> {
		const { isSideways, isReversed } = flows[direction];
		const itemOf = new Map(items.map((item) => [item.id, item]));
		const extents = new Map<Id, Extent>();
		for (const item of items) {
			const { x, y } = this.#middleOf(item);
			const flat = [x, item.rect.width - x] as const;
			const upright = [y, item.rect.height - y] as const;
			const along = isSideways ? flat : upright;
			extents.set(item.id, {
				along: isReversed ? [along[1], along[0]] : along,
				across: isSideways ? upright : flat,
			});
		}
		const edges = new Map(links.map(({ edge }) => [edge.id, edge]));
		const places = placeSpots(plan, {
			extents,
			gaps: flowGaps[this.options.spacing],
			textOf: ({ id }) => {
				const { width, height } = edgeTextSize(edges.get(id) as ChartEdge);
				if (width === 0) return { along: 0, across: 0 };
				const [flat, upright] = [width + lineBesideText, height + lineAboveText];
				return isSideways ? { along: flat, across: upright } : { along: upright, across: flat };
			},
			between: (a, b) => {
				const [one, other] = [a, b].map((id) => itemOf.get(id)?.parent ?? null);
				if (one === other || !one || !other || !frames) return { along: 0, across: 0 };
				const isFlat = (frames === 'stages') === isSideways;
				const room = [one, other].reduce((sum, frame) => {
					const { left, right, top, bottom } = this.#padding(frame);
					return sum + (isFlat ? left + right : top + bottom) / 2;
				}, 0);
				return frames === 'stages' ? { along: room, across: 0 } : { along: 0, across: room };
			},
			hasFrames: frames !== null,
		});
		return new Map(
			[...places].map(([id, { x, y }]) => {
				const along = isReversed ? -x : x;
				return [id, isSideways ? { x: along, y } : { x: y, y: along }];
			}),
		);
	}

	#boxAround(items: readonly Item[], middles: ReadonlyMap<Id, Point>): Box {
		const places = items.map((item) => {
			const [middle, inside] = [middles.get(item.id) as Point, this.#middleOf(item)];
			return { item, at: { x: middle.x - inside.x, y: middle.y - inside.y } };
		});
		const { x, y, width, height } = unionRects(
			places.map(({ item, at }) => ({ ...item.rect, ...at })),
		) as Rect;
		return { width, height, places: shiftPlaces(places, { x: -x, y: -y }) };
	}

	#noteEnds(plan: FlowPlan, links: readonly Link[], direction: LayoutDirection): void {
		const known = new Map(links.map((link) => [link.edge.id, link]));
		const endAt = (nodeId: Id, item: Item, { side, isShared }: PlannedEnd): Endpoint => ({
			type: 'node',
			nodeId,
			// A group has its lines at the shape in it that they belong to, wherever that is.
			side: item.nodeIds.length > 1 ? 'auto' : sidesAlong[direction][side],
			offset: isShared && item.nodeIds.length === 1 ? 0.5 : null,
		});
		for (const { id, leaves, arrives } of plan.links) {
			const { edge, from, to, fromNode, toNode } = known.get(id) as Link;
			const first = endAt(fromNode, from, leaves);
			const last = endAt(toNode, to, arrives);
			const isDrawnBack = edge.source.type === 'node' && edge.source.nodeId !== fromNode;
			this.#ends.set(
				id,
				isDrawnBack ? { source: last, target: first } : { source: first, target: last },
			);
		}
	}

	#placeOf(item: Item): Point {
		return this.#places.get(item) ?? { x: 0, y: 0 };
	}

	#sizeOf(item: Item): Size {
		return this.#sizes.get(item) ?? item.rect;
	}

	#readContainer(item: Item, level: Level, found: ReadonlyMap<string, Rect>): void {
		const { width, height } = found.get(item.id) as Rect;
		const { left, top, right, bottom } = this.#padding(item);
		const { above, below } = level;
		const strip = (box: Box | null): number => (box ? box.height + this.#gaps.siblings : 0);
		const span = this.#settleLayers(level.linked, item, found);
		const isSideways = this.#flowIn(item).isSideways;
		const least = this.#leastSize(item);
		const content = Math.max(span.end - left, above?.width ?? 0, below?.width ?? 0);
		const size = isSideways
			? { width: Math.max(least.width, left + content + right), height }
			: { width, height: Math.max(least.height, span.end + strip(below) + bottom) };
		this.#sizes.set(item, size);
		if (above) this.#placeBox(above, { x: left, y: top });
		if (below) this.#placeBox(below, { x: left, y: size.height - bottom - below.height });
	}

	/**
	 * Takes the places ELK found and sets the layers as close together as the lines between them
	 * allow. A gap grows only where the text on a line would not fit in it otherwise.
	 */
	#settleLayers(
		items: readonly Item[],
		level: Item | null,
		found: ReadonlyMap<string, Rect>,
	): { end: number } {
		const [axis, size] = this.#flowIn(level).isSideways
			? (['x', 'width'] as const)
			: (['y', 'height'] as const);
		const layers = this.#layersOf(items, axis, size, found);
		const layerOf = new Map(
			layers.flatMap(({ members }, index) => members.map(({ item }) => [item, index] as const)),
		);
		const arriving = new Map<number, Link[]>();
		for (const link of this.#linksAmong(items, level)) {
			const last = Math.max(layerOf.get(link.fromMember) ?? 0, layerOf.get(link.toMember) ?? 0);
			const links = arriving.get(last);
			if (links) links.push(link);
			else arriving.set(last, [link]);
		}

		let end = 0;
		for (const [index, layer] of layers.entries()) {
			const before = layers[index - 1];
			const start = before ? end + layer.start - before.end : layer.start;
			const { offsets, length } = this.#lineUp(layer, size);
			const place = (at: number): void => {
				for (const { item } of layer.members) {
					const { x, y } = found.get(item.id) as Rect;
					const across = { x: x + this.#inset(item), y };
					this.#places.set(item, { ...across, [axis]: at + (offsets.get(item) ?? 0) });
				}
			};
			place(start);
			const room = this.#missingRoom(arriving.get(index) ?? [], axis);
			if (room > 0) place(start + room);
			end = start + room + length;
		}
		return { end };
	}

	#layersOf(
		items: readonly Item[],
		axis: 'x' | 'y',
		size: 'width' | 'height',
		found: ReadonlyMap<string, Rect>,
	): Layer[] {
		const members = items
			.map((item) => {
				const rect = found.get(item.id) as Rect;
				return { item, start: rect[axis], length: rect[size] };
			})
			.sort((a, b) => a.start - b.start);
		const layers: Layer[] = [];
		for (const member of members) {
			const end = member.start + member.length;
			const last = layers.at(-1);
			if (last && member.start < last.end - 1) {
				last.members.push(member);
				last.end = Math.max(last.end, end);
			} else {
				layers.push({ start: member.start, end, members: [member] });
			}
		}
		return layers;
	}

	/** Lines up the pictures in a layer. Next to a container, shapes stay where ELK had them. */
	#lineUp(
		layer: Layer,
		size: 'width' | 'height',
	): { offsets: ReadonlyMap<Item, number>; length: number } {
		if (layer.members.some(({ item }) => item.children)) {
			const length = Math.max(...layer.members.map(({ item }) => this.#sizeOf(item)[size]));
			const offsets = layer.members.map(({ item, ...found }) => {
				const slack = layer.end - layer.start - found.length;
				const share = slack > 1 ? (found.start - layer.start) / slack : 0;
				return [item, share * (length - this.#sizeOf(item)[size])] as const;
			});
			return { offsets: new Map(offsets), length };
		}
		const middles = layer.members.map(({ item }) => {
			const [id] = item.nodeIds as [Id];
			const isSingle = item.nodeIds.length === 1;
			const centre = rectCentre(isSingle ? nodeRect(this.#node(id)) : item.rect);
			return size === 'width' ? centre.x - item.rect.x : centre.y - item.rect.y;
		});
		const middle = Math.max(...middles);
		const offsets = layer.members.map(
			({ item }, index) => [item, middle - (middles[index] as number)] as const,
		);
		const after = layer.members.map(({ item }, index) => item.rect[size] - (middles[index] ?? 0));
		return { offsets: new Map(offsets), length: middle + Math.max(...after) };
	}

	/** How much further apart two layers have to be for the lines between them and their text. */
	#missingRoom(links: readonly Link[], axis: 'x' | 'y'): number {
		const across = axis === 'x' ? 'y' : 'x';
		const size = axis === 'x' ? 'width' : 'height';
		const lines = links.map((link) => {
			const ends = [
				this.#rectsOfEnd(link.fromMember, link.fromNode),
				this.#rectsOfEnd(link.toMember, link.toNode),
			].sort((a, b) => a.picture[axis] - b.picture[axis]);
			const [first, last] = ends as [(typeof ends)[number], (typeof ends)[number]];
			const span = ends.map(({ picture }) => rectCentre(picture)[across]).sort((a, b) => a - b);
			const [low, high] = span as [number, number];
			return { text: edgeTextSize(link.edge)[size], first, last, low, high };
		});
		const isStraight = ({ low, high }: { low: number; high: number }): boolean => high - low < 2;
		const tracks = Math.min(mostTracks, mostSideBySide(lines.filter((line) => !isStraight(line))));
		const missing = lines.map((line) => {
			// A straight line has the room beside the picture too, above the text under it.
			const side = axis === 'x' && isStraight(line) ? 'picture' : 'outer';
			const [from, to] = [line.first[side], line.last[side]];
			const spare = isStraight(line)
				? axis === 'x'
					? lineBesideText
					: lineAboveText
				: clearOfText;
			const needed = line.text > 0 ? line.text + spare : clearOfTracks;
			return needed + tracks * trackWidth - (to[axis] - from[axis] - from[size]);
		});
		return Math.ceil(Math.max(0, ...missing));
	}

	/** An end of a line as placed so far, measured like the member that holds it. */
	#rectsOfEnd(member: Item, nodeId: Id): { picture: Rect; outer: Rect } {
		const item = this.#itemOfNode.get(nodeId) as Item;
		let { x, y } = this.#placeOf(item);
		for (let at = item; at !== member && at.parent; at = at.parent) {
			const place = this.#placeOf(at.parent);
			x += place.x;
			y += place.y;
		}
		if (item.children) {
			const { width, height } = this.#sizeOf(item);
			const rect = { x, y, width, height };
			return { picture: rect, outer: rect };
		}
		const node = this.#node(nodeId);
		const shift = (rect: Rect): Rect => ({
			...rect,
			x: rect.x - item.rect.x + x,
			y: rect.y - item.rect.y + y,
		});
		return { picture: shift(nodeRect(node)), outer: shift(nodeOuterRect(node)) };
	}

	#placeBox(box: Box, at: Point): void {
		for (const { item, at: inside } of shiftPlaces(box.places, at)) this.#places.set(item, inside);
	}

	#linksAmong(items: readonly Item[], level: Item | null): Link[] {
		const members = new Set(items);
		return (this.#links.get(level) ?? []).filter((link) => members.has(link.fromMember));
	}

	// Describing the page to ELK

	async #elkNode(
		item: Item,
		nodes: Map<Item, ElkNode>,
		links: Link[],
		strips: Map<Item, Level>,
	): Promise<ElkNode> {
		const node: ElkNode = { id: item.id };
		nodes.set(item, node);
		if (!item.children) return Object.assign(node, this.#solidElkNode(item));

		const level = await this.#arrangeLevel(item.children, item);
		const { above, below, linked } = level;
		const padding = this.#padding(item);
		const least = this.#leastSize(item);
		const across = padding.left + padding.right;
		if (linked.length === 0) {
			const contents = this.#stack([above, below]) as Box;
			this.#placeBox(contents, { x: padding.left, y: padding.top });
			this.#sizes.set(item, {
				width: Math.max(least.width, contents.width + across),
				height: Math.max(least.height, contents.height + padding.top + padding.bottom),
			});
			return Object.assign(node, this.#solidElkNode(item));
		}

		strips.set(item, level);
		links.push(...this.#linksAmong(linked, item));
		node.children = [];
		for (const child of linked) {
			node.children.push(await this.#elkNode(child, nodes, links, strips));
		}
		const strip = (box: Box | null): number => (box ? box.height + this.#gaps.siblings : 0);
		const width = Math.max(least.width, (above?.width ?? 0) + across, (below?.width ?? 0) + across);
		node.layoutOptions = {
			...this.#elkOptions(item),
			...this.#placeOption(item),
			'elk.padding': `[top=${padding.top + strip(above)},left=${padding.left},bottom=${padding.bottom + strip(below)},right=${padding.right}]`,
			'elk.nodeSize.constraints': 'MINIMUM_SIZE',
			'elk.nodeSize.minimum': `(${width},${least.height})`,
		};
		return node;
	}

	/** Empty room on the left of a shape, and as much on its right, for the text on its lines. */
	#inset(item: Item): number {
		if (item.children) return 0;
		return Math.max(0, (this.#textRoom.get(item) ?? 0) - item.rect.width) / 2;
	}

	#solidElkNode(item: Item): Partial<ElkNode> {
		const { width, height } = this.#sizeOf(item);
		return {
			width: width + this.#inset(item) * 2,
			height,
			ports: [],
			layoutOptions: { 'elk.portConstraints': 'FIXED_POS', ...this.#placeOption(item) },
		};
	}

	#placeOption(item: Item): Record<string, string> {
		const rank = this.#ranks.get(item);
		return rank === undefined ? {} : { 'elk.position': `(${rank},${rank})` };
	}

	#elkEdge(link: Link, index: number, nodes: ReadonlyMap<Item, ElkNode>): ElkExtendedEdge {
		const ends = [
			{ item: nodes.has(link.from) ? link.from : link.fromMember, nodeId: link.fromNode },
			{ item: nodes.has(link.to) ? link.to : link.toMember, nodeId: link.toNode },
		];
		if (this.#turned.has(link)) ends.reverse();
		const { out, in: into } = this.#flowIn(link.fromMember.parent);
		const [source, target] = ends.map(({ item, nodeId }, end) => {
			const node = nodes.get(item) as ElkNode;
			return node.ports ? this.#elkPort(node, item, nodeId, end === 0 ? out : into) : node.id;
		}) as [string, string];
		return { id: `line ${index}`, sources: [source], targets: [target] };
	}

	/** Lines meet a shape at the middle of its picture, not of the picture and its text together. */
	#elkPort(node: ElkNode, item: Item, nodeId: Id, side: Flow['out']): string {
		const id = `${nodeId} ${side}`;
		const ports = node.ports as ElkPort[];
		if (ports.some((port) => port.id === id)) return id;
		const { width = 0, height = 0 } = node;
		const { x, y } = rectCentre(this.#rectsOfEnd(item, nodeId).picture);
		const place = this.#placeOf(item);
		const middle = { x: x - place.x + this.#inset(item), y: y - place.y };
		const isSideways = side === 'EAST' || side === 'WEST';
		ports.push({
			id,
			x: isSideways ? (side === 'EAST' ? width : 0) : middle.x,
			y: isSideways ? middle.y : side === 'SOUTH' ? height : 0,
			width: 0,
			height: 0,
			layoutOptions: { 'elk.port.side': side },
		});
		return id;
	}

	#elkOptions(level: Item | null): Record<string, string> {
		const { layers, siblings, lines } = this.#gaps;
		return {
			'elk.algorithm': 'layered',
			'elk.direction': this.#flowIn(level).elk,
			'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
			'elk.edgeRouting': 'ORTHOGONAL',
			'elk.spacing.nodeNode': `${siblings}`,
			'elk.spacing.edgeNode': `${lines}`,
			'elk.spacing.edgeEdge': `${lines}`,
			'elk.layered.spacing.nodeNodeBetweenLayers': `${layers}`,
			'elk.layered.spacing.edgeNodeBetweenLayers': `${lines}`,
			'elk.layered.spacing.edgeEdgeBetweenLayers': `${lines}`,
			'elk.layered.crossingMinimization.greedySwitch.type': 'TWO_SIDED',
			'elk.layered.crossingMinimization.semiInteractive': `${this.options.order === 'keep'}`,
			'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
			'elk.layered.nodePlacement.favorStraightEdges': 'true',
		};
	}

	#padding(item: Item): Record<'top' | 'left' | 'bottom' | 'right', number> {
		const { padding } = this.#gaps;
		const shape = getShape(this.#node(item.id).shape);
		const isLane = shape.kind === 'container' && shape.frame === 'swimlane-horizontal';
		return {
			top: padding + (isLane || shape.kind !== 'container' ? 0 : ContainerHeaderSize - 8),
			left: padding + (isLane ? horizontalLaneHeader : 0),
			bottom: padding,
			right: padding,
		};
	}

	/** Room for the title in one line, within reason. */
	#leastSize(item: Item): Size {
		const node = this.#node(item.id);
		const shape = getShape(node.shape);
		if (shape.kind !== 'container') return { width: node.width, height: node.height };
		const { font, area } = nodeTextLayout(node);
		const title = Math.max(...node.text.split('\n').map((line) => measureText(line, font)));
		if (shape.frame === 'swimlane-horizontal') {
			const lines = Math.ceil(title / (horizontalLaneHeader - 24));
			return { width: 0, height: lines * font.fontSize * LineHeight + 16 };
		}
		const beside = shape.frame === 'box' ? area.x - node.x + 12 : 24;
		return { width: Math.min(widestTitle, Math.ceil(title) + beside), height: 0 };
	}

	// Writing the page

	#withPlaces(moving: readonly Item[], fixed: ReadonlySet<Item>, pin: Item | null): Page {
		const nodes = { ...this.page.nodes };
		const place = (items: readonly Item[], origin: Point): void => {
			for (const item of items) {
				const at = this.#placeOf(item);
				const left = origin.x + at.x;
				const top = origin.y + at.y;
				const size = item.children ? this.#sizeOf(item) : null;
				for (const id of item.nodeIds) {
					const node = this.#node(id);
					nodes[id] = {
						...node,
						x: left + node.x - item.rect.x,
						y: top + node.y - item.rect.y,
						...(size ? { width: toHalf(size.width), height: toHalf(size.height) } : {}),
					};
				}
				if (item.children) place(item.children, { x: left, y: top });
			}
		};
		place(moving, { x: 0, y: 0 });
		const roots = moving.flatMap((item) => item.nodeIds);
		const ids = [...new Set([...roots, ...descendantIds(this.page, roots)])];
		const shift = this.#landing(ids, nodes, fixed, pin);
		for (const id of ids) {
			const node = nodes[id] as ChartNode;
			nodes[id] = { ...node, x: toHalf(node.x + shift.x), y: toHalf(node.y + shift.y) };
		}
		return { ...this.page, nodes, edges: this.#withoutOldRoutes(nodes, fixed) };
	}

	/** How far to move the finished arrangement, so that it starts where the page started. */
	#landing(
		ids: readonly Id[],
		nodes: Readonly<Record<Id, ChartNode>>,
		fixed: ReadonlySet<Item>,
		pin: Item | null,
	): Point {
		if (pin) {
			const [id] = pin.nodeIds as [Id];
			const [before, after] = [this.#node(id), nodes[id] as ChartNode];
			return { x: before.x - after.x, y: before.y - after.y };
		}
		const before = unionRects(ids.map((id) => nodeOuterRect(this.#node(id)))) as Rect;
		const outer = ids.map((id) => {
			const node = nodes[id] as ChartNode;
			return { node, rect: nodeOuterRect(node) };
		});
		const after = unionRects(outer.map(({ rect }) => rect)) as Rect;
		// Whole numbers for the shape at the edge, so that the rest rounds alike every time.
		const leftmost = outer.find(({ rect }) => rect.x === after.x)?.node as ChartNode;
		const topmost = outer.find(({ rect }) => rect.y === after.y)?.node as ChartNode;
		const start = {
			x: Math.round(before.x + leftmost.x - after.x) - leftmost.x,
			y: Math.round(before.y + topmost.y - after.y) - topmost.y,
		};
		if (fixed.size === 0) return start;

		const gap = this.#gaps.siblings;
		const taken = [...fixed].map((item) => inflateRect(item.rect, gap - 1));
		const columns = [0, ...taken.map((rect) => Math.ceil(rect.x + rect.width - before.x))];
		const rows = [0, ...taken.map((rect) => Math.ceil(rect.y + rect.height - before.y))];
		const spots = columns.flatMap((x) => rows.map((y) => ({ x, y })));
		const isFree = ({ x, y }: Point): boolean =>
			x >= 0 &&
			y >= 0 &&
			!taken.some((rect) => rectsOverlap(rect, { ...after, x: before.x + x, y: before.y + y }));
		const [nearest] = spots.filter(isFree).sort((a, b) => a.x + a.y - b.x - b.y);
		return { x: start.x + (nearest?.x ?? 0), y: start.y + (nearest?.y ?? 0) };
	}

	#withoutOldRoutes(
		nodes: Readonly<Record<Id, ChartNode>>,
		fixed: ReadonlySet<Item>,
	): Page['edges'] {
		const shiftOf = (id: Id): Point => {
			const [before, after] = [this.#node(id), nodes[id] as ChartNode];
			return { x: after.x - before.x, y: after.y - before.y };
		};
		const itemAt = (end: Endpoint): Item | undefined =>
			end.type === 'node' ? this.#itemOfNode.get(end.nodeId) : undefined;
		const edges = Object.values(this.page.edges).map((edge) => {
			const { source, target } = edge;
			const [from, to] = [itemAt(source), itemAt(target)];
			const isStill = [from, to].every((item) => item && fixed.has(outermost(item)));
			if (isStill) return edge;
			const tied = source.type === 'node' ? source : target.type === 'node' ? target : null;
			const shift = tied ? shiftOf(tied.nodeId) : this.#shiftAt(source as Point, shiftOf);
			const movesWhole = !tied || (from === to && from?.children === null);
			if (movesWhole) {
				return {
					...edge,
					source: shiftEnd(source, shift),
					target: shiftEnd(target, shift),
					waypoints: edge.waypoints.map((point) => shiftPoint(point, shift)),
				};
			}
			return {
				...edge,
				source: freshEnd(source, shift),
				target: freshEnd(target, shift),
				...this.#ends.get(edge.id),
				waypoints: [],
				labelPosition: null,
			};
		});
		return Object.fromEntries(edges.map((edge) => [edge.id, edge]));
	}

	/** A line tied to nothing goes along with the innermost container it starts in. */
	#shiftAt(point: Point, shiftOf: (id: Id) => Point): Point {
		const [container] = Object.values(this.page.nodes)
			.filter(
				(node) =>
					getShape(node.shape).kind === 'container' && rectContainsPoint(nodeRect(node), point),
			)
			.sort((a, b) => a.width * a.height - b.width * b.height);
		return container ? shiftOf(container.id) : { x: 0, y: 0 };
	}
}

function flowLinks(links: readonly Link[]): FlowLink[] {
	return links.map(({ edge, from, to }) => ({ id: edge.id, from: from.id, to: to.id }));
}

/** Every place ELK found, each measured from the container it is in. */
function placesById(graph: ElkNode): Map<string, Rect> {
	const found = new Map<string, Rect>();
	const pending = [...(graph.children ?? [])];
	while (pending.length > 0) {
		const { id, x = 0, y = 0, width = 0, height = 0, children = [] } = pending.pop() as ElkNode;
		found.set(id, { x, y, width, height });
		pending.push(...children);
	}
	return found;
}

/** The most spans that share one spot. */
function mostSideBySide(spans: readonly { low: number; high: number }[]): number {
	const covering = spans.map(({ low }) => spans.filter((b) => b.low <= low && b.high >= low));
	return Math.max(0, ...covering.map((found) => found.length));
}

function toHalf(value: number): number {
	return Math.round(value * 2) / 2 || 0;
}

function shiftPoint(point: Point, by: Point): Point {
	return { x: toHalf(point.x + by.x), y: toHalf(point.y + by.y) };
}

function shiftEnd(end: Endpoint, by: Point): Endpoint {
	return end.type === 'point' ? { type: 'point', ...shiftPoint(end, by) } : end;
}

function freshEnd(end: Endpoint, by: Point): Endpoint {
	return end.type === 'node' ? { ...end, side: 'auto', offset: null } : shiftEnd(end, by);
}

/** A group whose shapes were never placed has no arrangement worth keeping. */
function isPiledUp(group: readonly ChartNode[]): boolean {
	const places = new Set(group.map(({ x, y }) => `${x} ${y}`));
	return places.size < group.length;
}
