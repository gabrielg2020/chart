import { type ChartEdge, type Id, type Point, type Rect, rectCentre } from '@chart/diagram';

export interface Size {
	width: number;
	height: number;
}

/** Something that is moved as one: a shape, a group, or a container with what is in it. */
export interface Item {
	id: string;
	parent: Item | null;
	/** The nodes it stands for. A container that is arranged inside stands for itself only. */
	nodeIds: Id[];
	/** What it takes up on the page now, with the text under icons. */
	rect: Rect;
	/** Null when its inside stays as it is. */
	children: Item[] | null;
	isLocked: boolean;
}

/** A line between two items, kept at the innermost level that has both of them in it. */
export interface Link {
	edge: ChartEdge;
	from: Item;
	to: Item;
	fromNode: Id;
	toNode: Id;
	/** The members of that level which hold the two ends. */
	fromMember: Item;
	toMember: Item;
}

/** From the outermost container down to the item itself. */
export function pathTo(item: Item): Item[] {
	const path: Item[] = [];
	for (let at: Item | null = item; at; at = at.parent) path.unshift(at);
	return path;
}

export function outermost(item: Item): Item {
	return item.parent ? outermost(item.parent) : item;
}

/** Left to right and top to bottom, as the eye goes over a page. */
export function readingOrder<T extends { rect: Rect }>(items: readonly T[]): T[] {
	const left = [...items].sort((a, b) => a.rect.y - b.rect.y);
	const ordered: T[] = [];
	while (left.length > 0) {
		const { rect } = left[0] as T;
		const isLater = left.findIndex((item) => item.rect.y >= rect.y + rect.height / 2);
		const row = left.splice(0, isLater <= 0 ? left.length : isLater);
		ordered.push(...row.sort((a, b) => rectCentre(a.rect).x - rectCentre(b.rect).x));
	}
	return ordered;
}

/** Splits siblings into sets that no line joins. Those joined to the outside count as one set. */
export function components(
	members: readonly Item[],
	links: readonly Link[],
	linkedOutside: ReadonlySet<Item>,
): Item[][] {
	const leaders = new Map(members.map((item) => [item, item]));
	const leaderOf = (item: Item): Item => {
		let leader = item;
		while (leaders.get(leader) !== leader) leader = leaders.get(leader) as Item;
		leaders.set(item, leader);
		return leader;
	};
	const join = (a: Item, b: Item): void => {
		leaders.set(leaderOf(a), leaderOf(b));
	};
	for (const link of links) join(link.fromMember, link.toMember);
	const outside = members.filter((item) => linkedOutside.has(item));
	for (const item of outside.slice(1)) join(item, outside[0] as Item);
	const sets = new Map<Item, Item[]>();
	for (const item of members) {
		const leader = leaderOf(item);
		const set = sets.get(leader);
		if (set) set.push(item);
		else sets.set(leader, [item]);
	}
	return [...sets.values()];
}

/** Items with settled places, measured from the top left of the box. */
export interface Box extends Size {
	places: { item: Item; at: Point }[];
}
