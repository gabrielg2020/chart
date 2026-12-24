import { ancestorIds } from './hierarchy.ts';
import { isSame, patchEdge, patchNode } from './patch.ts';
import type {
	ChartDocument,
	ChartEdge,
	ChartNode,
	EdgePatch,
	Endpoint,
	Id,
	NodePatch,
	Operation,
	Page,
} from './schema.ts';

function endpointExists(page: Page, endpoint: Endpoint): boolean {
	return endpoint.type === 'point' || endpoint.nodeId in page.nodes;
}

/**
 * Drops lines whose shape is gone and lifts shapes out of parents that are gone or loop back on
 * themselves. Everyone who applies the same operations ends up with the same tidy page.
 */
export function tidyPage(page: Page): Page {
	let { nodes, edges } = page;
	for (const edge of Object.values(page.edges)) {
		if (endpointExists(page, edge.source) && endpointExists(page, edge.target)) continue;
		if (edges === page.edges) edges = { ...edges };
		delete edges[edge.id];
	}
	for (const node of Object.values(page.nodes)) {
		if (node.parentId === null) continue;
		const missing = !(node.parentId in nodes);
		const loops =
			node.parentId === node.id ||
			ancestorIds({ ...page, nodes }, node.id).some((id) => nodes[id]?.parentId === node.id);
		if (!missing && !loops) continue;
		if (nodes === page.nodes) nodes = { ...nodes };
		nodes[node.id] = { ...node, parentId: null };
	}
	return nodes === page.nodes && edges === page.edges ? page : { ...page, nodes, edges };
}

/** One page with its records copied at most once, however many operations touch it. */
class PageDraft {
	private nodesCopied = false;
	private edgesCopied = false;

	constructor(public page: Page) {}

	get nodes(): Record<Id, ChartNode> {
		if (!this.nodesCopied) {
			this.page = { ...this.page, nodes: { ...this.page.nodes } };
			this.nodesCopied = true;
		}
		return this.page.nodes;
	}

	get edges(): Record<Id, ChartEdge> {
		if (!this.edgesCopied) {
			this.page = { ...this.page, edges: { ...this.page.edges } };
			this.edgesCopied = true;
		}
		return this.page.edges;
	}
}

/**
 * Applies operations in order. An operation on something that no longer exists is skipped rather
 * than refused, because someone else may have removed it first.
 */
export function applyOperations(
	document: ChartDocument,
	operations: readonly Operation[],
): ChartDocument {
	if (operations.length === 0) return document;
	let drafts = document.pages.map((page) => new PageDraft(page));
	const find = (id: Id): PageDraft | undefined => drafts.find((draft) => draft.page.id === id);

	for (const operation of operations) {
		switch (operation.type) {
			case 'putNode': {
				const draft = find(operation.pageId);
				if (draft) draft.nodes[operation.node.id] = operation.node;
				break;
			}
			case 'patchNode': {
				const draft = find(operation.pageId);
				const node = draft?.page.nodes[operation.id];
				if (draft && node) draft.nodes[operation.id] = patchNode(node, operation.patch);
				break;
			}
			case 'removeNode': {
				const draft = find(operation.pageId);
				const node = draft?.page.nodes[operation.id];
				if (!draft || !node) break;
				delete draft.nodes[operation.id];
				for (const child of Object.values(draft.page.nodes)) {
					if (child.parentId === node.id) {
						draft.nodes[child.id] = { ...child, parentId: node.parentId };
					}
				}
				break;
			}
			case 'putEdge': {
				const draft = find(operation.pageId);
				if (draft) draft.edges[operation.edge.id] = operation.edge;
				break;
			}
			case 'patchEdge': {
				const draft = find(operation.pageId);
				const edge = draft?.page.edges[operation.id];
				if (draft && edge) draft.edges[operation.id] = patchEdge(edge, operation.patch);
				break;
			}
			case 'removeEdge': {
				const draft = find(operation.pageId);
				if (draft?.page.edges[operation.id]) delete draft.edges[operation.id];
				break;
			}
			case 'putPage': {
				drafts = drafts.filter((draft) => draft.page.id !== operation.page.id);
				drafts.splice(operation.index, 0, new PageDraft(operation.page));
				break;
			}
			case 'patchPage': {
				const draft = find(operation.pageId);
				if (draft) draft.page = { ...draft.page, name: operation.name };
				break;
			}
			case 'movePage': {
				const draft = find(operation.pageId);
				if (!draft) break;
				drafts = drafts.filter((other) => other !== draft);
				drafts.splice(operation.index, 0, draft);
				break;
			}
			case 'removePage': {
				if (drafts.length > 1) {
					drafts = drafts.filter((draft) => draft.page.id !== operation.pageId);
				}
				break;
			}
		}
	}
	return { ...document, pages: drafts.map((draft) => tidyPage(draft.page)) };
}

function diffClearable(from: object, to: object): Record<string, unknown> | undefined {
	const patch: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(to)) {
		if (!isSame(from[key as keyof typeof from], value)) patch[key] = value;
	}
	for (const key of Object.keys(from)) {
		if (!Object.hasOwn(to, key)) patch[key] = null;
	}
	return Object.keys(patch).length > 0 ? patch : undefined;
}

const clearableFields = new Set(['style', 'properties']);

function diffFields(from: object, to: object): Record<string, unknown> | undefined {
	const patch: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(to)) {
		const before = from[key as keyof typeof from] as unknown;
		if (isSame(before, value)) continue;
		patch[key] = clearableFields.has(key)
			? diffClearable(before as object, value as object)
			: value;
	}
	return Object.keys(patch).length > 0 ? patch : undefined;
}

function diffPage(from: Page, to: Page): Operation[] {
	const operations: Operation[] = [];
	const pageId = to.id;
	if (from.name !== to.name) operations.push({ type: 'patchPage', pageId, name: to.name });
	if (from.edges !== to.edges) {
		for (const id of Object.keys(from.edges)) {
			if (!(id in to.edges)) operations.push({ type: 'removeEdge', pageId, id });
		}
	}
	if (from.nodes !== to.nodes) {
		for (const node of Object.values(to.nodes)) {
			if (!(node.id in from.nodes)) operations.push({ type: 'putNode', pageId, node });
		}
		// Children are moved out before their old parent goes, so nothing is lifted by accident.
		for (const node of Object.values(to.nodes)) {
			const before = from.nodes[node.id];
			if (!before || before === node) continue;
			const patch = diffFields(before, node) as NodePatch | undefined;
			if (patch) operations.push({ type: 'patchNode', pageId, id: node.id, patch });
		}
		for (const id of Object.keys(from.nodes)) {
			if (!(id in to.nodes)) operations.push({ type: 'removeNode', pageId, id });
		}
	}
	if (from.edges !== to.edges) {
		for (const edge of Object.values(to.edges)) {
			const before = from.edges[edge.id];
			if (before === edge) continue;
			if (!before) {
				operations.push({ type: 'putEdge', pageId, edge });
				continue;
			}
			const patch = diffFields(before, edge) as EdgePatch | undefined;
			if (patch) operations.push({ type: 'patchEdge', pageId, id: edge.id, patch });
		}
	}
	return operations;
}

/** The operations that turn one document into another. Applying them to `from` gives `to`. */
export function diffDocuments(from: ChartDocument, to: ChartDocument): Operation[] {
	if (from === to) return [];
	const operations: Operation[] = [];
	const before = new Map(from.pages.map((page) => [page.id, page]));
	const after = new Set(to.pages.map((page) => page.id));

	for (const [index, page] of to.pages.entries()) {
		if (!before.has(page.id)) operations.push({ type: 'putPage', page, index });
	}
	for (const page of from.pages) {
		if (!after.has(page.id)) operations.push({ type: 'removePage', pageId: page.id });
	}
	const order = applyOperations(from, operations).pages.map((page) => page.id);
	for (const [index, page] of to.pages.entries()) {
		if (order[index] === page.id) continue;
		operations.push({ type: 'movePage', pageId: page.id, index });
		order.splice(order.indexOf(page.id), 1);
		order.splice(index, 0, page.id);
	}
	for (const page of to.pages) {
		const previous = before.get(page.id);
		if (previous && previous !== page) operations.push(...diffPage(previous, page));
	}
	return operations;
}
