import { ancestorIds } from '../model/hierarchy.ts';
import { patchEdge, patchNode } from '../model/patch.ts';
import type {
	ChartEdge,
	ChartNode,
	EdgePatch,
	Endpoint,
	Id,
	NodePatch,
	Page,
} from '../model/schema.ts';
import { containerFor } from './containers.ts';
import { dropNodes } from './nesting.ts';
import {
	editableEdges,
	editableNodes,
	findEdge,
	findNode,
	hasRoomFor,
	putElements,
} from './shared.ts';
import { levelAbove } from './stacking.ts';

/** Removes elements, and the contents of a container with it. Anything locked stays. */
export function removeElements(page: Page, ids: Iterable<Id>): Page {
	const given = [...ids];
	const contents = Map.groupBy(Object.values(page.nodes), (node) => node.parentId);
	const doomed = new Set<Id>();
	const pending = editableNodes(page, given);
	for (let node = pending.pop(); node; node = pending.pop()) {
		if (doomed.has(node.id) || node.locked) continue;
		doomed.add(node.id);
		pending.push(...(contents.get(node.id) ?? []));
	}
	return dropNodes(page, doomed, new Set(editableEdges(page, given).map((edge) => edge.id)));
}

function canSitIn(page: Page, node: ChartNode, parentId: Id | null): boolean {
	if (parentId === null) return true;
	if (parentId === node.id || !findNode(page, parentId)) return false;
	return !ancestorIds(page, parentId).includes(node.id);
}

/**
 * Changes the given fields as they are: a new position does not bring the contents of a container
 * along. A style or property set to null goes back to its default. A parent that is gone, or that
 * sits inside the shape itself, is ignored.
 */
export function patchNodes(page: Page, ids: Iterable<Id>, patch: NodePatch): Page {
	const { parentId, ...fields } = patch;
	const nodes = editableNodes(page, ids);
	if (parentId === undefined) {
		return putElements(
			page,
			nodes.map((node) => patchNode(node, fields)),
		);
	}
	return nodes.reduce(
		(current, node) =>
			putElements(current, [patchNode(node, canSitIn(current, node, parentId) ? patch : fields)]),
		page,
	);
}

function canAttach(page: Page, endpoint: Endpoint | undefined): boolean {
	return endpoint?.type !== 'node' || findNode(page, endpoint.nodeId) !== undefined;
}

/** Changes the given fields. An end on a shape that is gone is ignored. */
export function patchEdges(page: Page, ids: Iterable<Id>, patch: EdgePatch): Page {
	const { source, target, ...fields } = patch;
	const usable: EdgePatch = {
		...fields,
		...(canAttach(page, source) && { source }),
		...(canAttach(page, target) && { target }),
	};
	return putElements(
		page,
		[],
		editableEdges(page, ids).map((edge) => patchEdge(edge, usable)),
	);
}

function isTaken(page: Page, id: Id): boolean {
	return findNode(page, id) !== undefined || findEdge(page, id) !== undefined;
}

/**
 * Adds a shape on top, in the container under it unless it already names one on the page. A page
 * that is full, or that already has the id, is returned as it is.
 */
export function addNode(page: Page, node: ChartNode): Page {
	if (isTaken(page, node.id) || !hasRoomFor(page, 1, 0)) return page;
	const named = node.parentId !== null && findNode(page, node.parentId);
	const parentId = named ? node.parentId : (containerFor(page, node)?.id ?? null);
	return putElements(page, [{ ...node, parentId, z: levelAbove(Object.values(page.nodes)) }]);
}

/** Adds a line on top. A page that lacks either of its shapes is returned as it is. */
export function addEdge(page: Page, edge: ChartEdge): Page {
	if (isTaken(page, edge.id) || !hasRoomFor(page, 0, 1)) return page;
	if (!canAttach(page, edge.source) || !canAttach(page, edge.target)) return page;
	return putElements(page, [], [{ ...edge, z: levelAbove(Object.values(page.edges)) }]);
}
