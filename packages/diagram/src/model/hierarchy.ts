import type { ChartNode, Id, Page } from './schema.ts';

/** Every node inside any of the given ones, at any depth. The given ids are not included. */
export function descendantIds(page: Page, ids: Iterable<Id>): Set<Id> {
	const roots = new Set(ids);
	const childrenByParent = new Map<Id, Id[]>();
	for (const node of Object.values(page.nodes)) {
		if (node.parentId === null) continue;
		const siblings = childrenByParent.get(node.parentId);
		if (siblings) siblings.push(node.id);
		else childrenByParent.set(node.parentId, [node.id]);
	}
	const found = new Set<Id>();
	const pending = [...roots];
	while (pending.length > 0) {
		for (const child of childrenByParent.get(pending.pop() as Id) ?? []) {
			if (found.has(child) || roots.has(child)) continue;
			found.add(child);
			pending.push(child);
		}
	}
	return found;
}

export function ancestorIds(page: Page, id: Id): Id[] {
	const ancestors = new Set<Id>();
	let parentId = page.nodes[id]?.parentId ?? null;
	while (parentId !== null && !ancestors.has(parentId) && parentId !== id) {
		ancestors.add(parentId);
		parentId = page.nodes[parentId]?.parentId ?? null;
	}
	return [...ancestors];
}

export function nodeDepth(page: Page, id: Id): number {
	return ancestorIds(page, id).length;
}

export function childNodes(page: Page, id: Id | null): ChartNode[] {
	return Object.values(page.nodes).filter((node) => node.parentId === id);
}
