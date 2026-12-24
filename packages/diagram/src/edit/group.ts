import { newId } from '../model/create.ts';
import type { Id, Page } from '../model/schema.ts';
import { presentEdges, presentNodes, putElements } from './shared.ts';

/** The given elements with the rest of every group they belong to. */
export function withGroups(page: Page, ids: Iterable<Id>): Set<Id> {
	const given = [...ids];
	const nodes = presentNodes(page, given);
	const groups = new Set(nodes.flatMap((node) => node.groupId ?? []));
	const all = new Set([...nodes, ...presentEdges(page, given)].map((element) => element.id));
	if (groups.size === 0) return all;
	for (const node of Object.values(page.nodes)) {
		if (node.groupId !== null && groups.has(node.groupId)) all.add(node.id);
	}
	return all;
}

/** Groups shapes. Groups are flat, so grouping one with something else merges the two. */
export function groupNodes(page: Page, ids: Iterable<Id>): Page {
	const members = presentNodes(page, withGroups(page, ids));
	if (members.length < 2) return page;
	const current = members[0]?.groupId ?? null;
	if (current !== null && members.every((node) => node.groupId === current)) return page;
	const groupId = newId();
	return putElements(
		page,
		members.map((node) => ({ ...node, groupId })),
	);
}

/** Breaks up every group that any of these belong to. */
export function ungroupNodes(page: Page, ids: Iterable<Id>): Page {
	const members = presentNodes(page, withGroups(page, ids));
	return putElements(
		page,
		members.map((node) => ({ ...node, groupId: null })),
	);
}

export function setLocked(page: Page, ids: Iterable<Id>, locked: boolean): Page {
	const given = [...ids];
	return putElements(
		page,
		presentNodes(page, given).map((node) => ({ ...node, locked })),
		presentEdges(page, given).map((edge) => ({ ...edge, locked })),
	);
}
