import { isContainerShape } from '@chart/catalogue';
import {
	ancestorIds,
	type ChartNode,
	childNodes,
	descendantIds,
	fitContainer,
	type Id,
	inflateRect,
	moveElements,
	nodeOuterRect,
	type Page,
	type Point,
	patchNodes,
	placeInContainers,
	type Rect,
	rectsOverlap,
	unionRects,
} from '@chart/diagram';

/** Room left between shapes, wide enough for a line and a short label. */
const gap = 72;
const clearance = 20;
const containerPadding = { side: 32, top: 56 };
const step = 24;

function isContainer(node: ChartNode): boolean {
	return isContainerShape(node.shape);
}

const none: ReadonlySet<Id> = new Set();

/** The room a shape takes with everything in it, apart from what is still waiting for a place. */
function footprint(page: Page, id: Id, waiting = none): Rect {
	const contents = [...descendantIds(page, [id])].filter((child) => !waiting.has(child));
	const rects = [id, ...contents].map((each) => nodeOuterRect(page.nodes[each] as ChartNode));
	return unionRects(rects) as Rect;
}

function without(page: Page, ids: ReadonlySet<Id>): Page {
	const nodes = Object.entries(page.nodes).filter(([id]) => !ids.has(id));
	return { ...page, nodes: Object.fromEntries(nodes) };
}

/** Sizes new containers around the contents that do have a place, innermost first. */
export function fitAroundPlaced(page: Page, unplaced: Set<Id>): Page {
	const depth = (id: Id): number => ancestorIds(page, id).length;
	let next = page;
	for (const id of [...unplaced].sort((a, b) => depth(b) - depth(a))) {
		if (!childNodes(next, id).some((child) => !unplaced.has(child.id))) continue;
		unplaced.delete(id);
		const fitted = fitContainer(without(next, unplaced), id).nodes[id] as ChartNode;
		next = { ...next, nodes: { ...next.nodes, [id]: fitted } };
	}
	return next;
}

/** Gives shapes with a position but no named container the one they landed in. */
export function settleShapes(page: Page, ids: Iterable<Id>, unplaced: ReadonlySet<Id>): Page {
	const settled = placeInContainers(without(page, unplaced), ids);
	return { ...page, nodes: { ...page.nodes, ...settled.nodes } };
}

function moveTo(page: Page, id: Id, corner: Point): Page {
	const rect = footprint(page, id);
	return moveElements(page, [id], { x: corner.x - rect.x, y: corner.y - rect.y });
}

/** Sets out the new contents of new containers in rows, innermost first, and sizes the containers. */
function packContainers(page: Page, unplaced: ReadonlySet<Id>, id: Id): Page {
	const node = page.nodes[id] as ChartNode;
	if (!isContainer(node)) return page;
	const contents = childNodes(page, id).filter((child) => unplaced.has(child.id));
	if (contents.length === 0) return page;
	let next = page;
	for (const child of contents) next = packContainers(next, unplaced, child.id);

	const columns = Math.ceil(Math.sqrt(contents.length));
	let y = node.y + containerPadding.top;
	for (let start = 0; start < contents.length; start += columns) {
		let x = node.x + containerPadding.side;
		let rowHeight = 0;
		for (const child of contents.slice(start, start + columns)) {
			next = moveTo(next, child.id, { x, y });
			const placed = footprint(next, child.id);
			x += placed.width + gap;
			rowHeight = Math.max(rowHeight, placed.height);
		}
		y += rowHeight + gap;
	}
	return fitContainer(next, id);
}

function neighbours(page: Page, id: Id, unplaced: ReadonlySet<Id>): ChartNode[] {
	const own = descendantIds(page, [id]).add(id);
	const found: ChartNode[] = [];
	for (const edge of Object.values(page.edges)) {
		if (edge.source.type !== 'node' || edge.target.type !== 'node') continue;
		const { nodeId: from } = edge.source;
		const { nodeId: to } = edge.target;
		const other = own.has(from) ? to : own.has(to) ? from : null;
		if (other === null || own.has(other) || unplaced.has(other)) continue;
		const node = page.nodes[other];
		if (node) found.push(node);
	}
	return found;
}

function obstacles(page: Page, id: Id, unplaced: ReadonlySet<Id>, parentId: Id | null): Rect[] {
	const own = descendantIds(page, [id]).add(id);
	return childNodes(page, parentId)
		.filter((node) => !own.has(node.id) && !unplaced.has(node.id))
		.map((node) => footprint(page, node.id, unplaced));
}

function isFree(rect: Rect, taken: Rect[], within: Rect | null): boolean {
	if (taken.some((other) => rectsOverlap(inflateRect(rect, clearance), other))) return false;
	return (
		within === null ||
		(rect.x >= within.x + containerPadding.side &&
			rect.y >= within.y + containerPadding.top &&
			rect.x + rect.width <= within.x + within.width - containerPadding.side &&
			rect.y + rect.height <= within.y + within.height - containerPadding.side)
	);
}

/** Beside a shape it is joined to, trying the right first because most charts read that way. */
function besideNeighbour(
	size: Rect,
	near: ChartNode[],
	taken: Rect[],
	within: Rect | null,
): Point | null {
	for (const node of near) {
		const rect = nodeOuterRect(node);
		const middle = {
			x: rect.x + rect.width / 2 - size.width / 2,
			y: node.y + node.height / 2 - size.height / 2,
		};
		const spots: Point[] = [
			{ x: rect.x + rect.width + gap, y: middle.y },
			{ x: middle.x, y: rect.y + rect.height + gap },
			{ x: middle.x, y: rect.y - gap - size.height },
			{ x: rect.x - gap - size.width, y: middle.y },
		];
		const free = spots.find((spot) => isFree({ ...size, ...spot }, taken, within));
		if (free) return free;
	}
	return null;
}

function anywhereInside(size: Rect, within: Rect, taken: Rect[]): Point | null {
	for (let y = within.y + containerPadding.top; y < within.y + within.height; y += step) {
		for (let x = within.x + containerPadding.side; x < within.x + within.width; x += step) {
			if (isFree({ ...size, x, y }, taken, within)) return { x, y };
		}
	}
	return null;
}

function growAround(page: Page, id: Id | null, unplaced: ReadonlySet<Id>): Page {
	let next = page;
	let current = id;
	while (current !== null) {
		const node = next.nodes[current] as ChartNode;
		const contents = childNodes(next, current)
			.filter((child) => !unplaced.has(child.id))
			.map((child) => footprint(next, child.id, unplaced));
		const needed = unionRects([
			node,
			...contents.map((rect) => ({
				x: rect.x - containerPadding.side,
				y: rect.y - containerPadding.top,
				width: rect.width + containerPadding.side * 2,
				height: rect.height + containerPadding.top + containerPadding.side,
			})),
		]) as Rect;
		next = patchNodes(next, [current], needed);
		current = node.parentId;
	}
	return next;
}

/**
 * Finds room for shapes that were added without a position. Nothing already on the page moves,
 * though a container may grow to hold what was added to it.
 */
export function placeShapes(page: Page, ids: readonly Id[]): Page {
	const unplaced = new Set(ids);
	let next = page;
	const tops = ids.filter((id) => !unplaced.has(page.nodes[id]?.parentId ?? ''));
	for (const id of tops) next = packContainers(next, unplaced, id);

	const waiting = [...tops];
	while (waiting.length > 0) {
		const joined = waiting.findIndex((id) => neighbours(next, id, unplaced).length > 0);
		const [id] = waiting.splice(Math.max(0, joined), 1) as [Id];
		const parentId = next.nodes[id]?.parentId ?? null;
		const parent = parentId === null ? null : (next.nodes[parentId] as ChartNode);
		const size = footprint(next, id);
		const taken = obstacles(next, id, unplaced, parentId);
		const near = neighbours(next, id, unplaced);
		const bounds = unionRects(taken);
		const fallback: Point = parent
			? {
					x: bounds?.x ?? parent.x + containerPadding.side,
					y: bounds ? bounds.y + bounds.height + gap : parent.y + containerPadding.top,
				}
			: { x: bounds ? bounds.x + bounds.width + gap : 0, y: bounds?.y ?? 0 };
		const spot =
			besideNeighbour(size, near, taken, parent) ??
			(parent ? anywhereInside(size, parent, taken) : null) ??
			fallback;
		next = moveTo(next, id, { x: Math.round(spot.x), y: Math.round(spot.y) });
		for (const placed of [id, ...descendantIds(next, [id])]) unplaced.delete(placed);
		next = growAround(next, parentId, unplaced);
	}
	return next;
}
