import {
	edgeDrawnRect,
	type Id,
	nodeOuterRect,
	type Page,
	type Rect,
	type RouteMap,
	rectContainsRect,
	rectsOverlap,
} from '@chart/diagram';

/** A page as it can be seen at one moment. */
export interface Sight {
	page: Page;
	routes: RouteMap;
	/** The part of the page on screen. */
	visible: Rect;
}

export function elementRect({ page, routes }: Omit<Sight, 'visible'>, id: Id): Rect | null {
	const node = page.nodes[id];
	if (node) return nodeOuterRect(node);
	const edge = page.edges[id];
	const route = routes.get(id);
	return edge && route ? edgeDrawnRect(edge, route) : null;
}

export function isSeen(sight: Sight, id: Id): boolean {
	const rect = elementRect(sight, id);
	return rect !== null && rectsOverlap(rect, sight.visible);
}

function inFullView(sight: Sight): Id[] {
	const { nodes, edges } = sight.page;
	return [...Object.keys(nodes), ...Object.keys(edges)].filter((id) => {
		const rect = elementRect(sight, id);
		return rect !== null && rectContainsRect(sight.visible, rect);
	});
}

/** What was added or changed between two versions of a page. */
function changedIds(before: Page, after: Page): Id[] {
	return [
		...Object.keys(after.nodes).filter((id) => after.nodes[id] !== before.nodes[id]),
		...Object.keys(after.edges).filter((id) => after.edges[id] !== before.edges[id]),
	];
}

/**
 * What to bring into view after a change that was not made where someone was looking. When none of
 * what it touched can be seen, that is all of it. When only some can, but all could until now, it is
 * that with everything else that was in full view. `before` is null if another page was showing.
 */
export function lostFromSight(was: Page, before: Sight | null, after: Sight): Id[] {
	const changed = changedIds(was, after.page);
	const seen = changed.filter((id) => isSeen(after, id)).length;
	if (seen === changed.length) return [];
	if (seen === 0) return changed;
	const wasAllSeen = before !== null && changed.every((id) => isSeen(before, id));
	return wasAllSeen ? [...new Set([...changed, ...inFullView(before)])] : [];
}
