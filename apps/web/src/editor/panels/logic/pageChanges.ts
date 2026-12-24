import { type ChartDocument, createPage, type Id, Limits, newId, type Page } from '@chart/diagram';

/** The first `Page 3` style name nobody is using. */
export function nextPageName(document: ChartDocument): string {
	const names = new Set(document.pages.map((page) => page.name));
	let number = document.pages.length + 1;
	while (names.has(`Page ${number}`)) number += 1;
	return `Page ${number}`;
}

export function canAddPage(document: ChartDocument): boolean {
	return document.pages.length < Limits.pages;
}

export function addPage(document: ChartDocument, id: Id): ChartDocument {
	if (!canAddPage(document)) return document;
	const page = createPage({ id, name: nextPageName(document) });
	return { ...document, pages: [...document.pages, page] };
}

export function renamePage(document: ChartDocument, id: Id, name: string): ChartDocument {
	const trimmed = name.trim().slice(0, 100);
	if (trimmed === '') return document;
	return {
		...document,
		pages: document.pages.map((page) => (page.id === id ? { ...page, name: trimmed } : page)),
	};
}

/** A copy under new ids, since agents find shapes by id wherever they are in a chart. */
function copyPage(page: Page, id: Id, name: string): Page {
	const ids = new Map<Id, Id>();
	const fresh = (old: Id): Id => {
		const known = ids.get(old);
		if (known) return known;
		const created = newId();
		ids.set(old, created);
		return created;
	};
	const end = <End extends { type: string; nodeId?: Id }>(endpoint: End): End =>
		endpoint.nodeId === undefined ? endpoint : { ...endpoint, nodeId: fresh(endpoint.nodeId) };
	const nodes = Object.values(page.nodes).map((node) => ({
		...node,
		id: fresh(node.id),
		parentId: node.parentId === null ? null : fresh(node.parentId),
		groupId: node.groupId === null ? null : fresh(node.groupId),
	}));
	const edges = Object.values(page.edges).map((edge) => ({
		...edge,
		id: fresh(edge.id),
		source: end(edge.source),
		target: end(edge.target),
	}));
	return {
		id,
		name,
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	};
}

/** Puts a copy right after the original. */
export function duplicatePage(document: ChartDocument, id: Id, copyId: Id): ChartDocument {
	const index = document.pages.findIndex((page) => page.id === id);
	const page = document.pages[index];
	if (!page || !canAddPage(document)) return document;
	const copy = copyPage(page, copyId, `${page.name.slice(0, 95)} copy`);
	return { ...document, pages: document.pages.toSpliced(index + 1, 0, copy) };
}

export function removePage(document: ChartDocument, id: Id): ChartDocument {
	if (document.pages.length < 2) return document;
	return { ...document, pages: document.pages.filter((page) => page.id !== id) };
}

/** `to` is where the page ends up once it has been taken out of its old place. */
export function movePage(document: ChartDocument, id: Id, to: number): ChartDocument {
	const from = document.pages.findIndex((page) => page.id === id);
	const page = document.pages[from];
	const place = Math.max(0, Math.min(document.pages.length - 1, to));
	if (!page || from === place) return document;
	return { ...document, pages: document.pages.toSpliced(from, 1).toSpliced(place, 0, page) };
}

/** Puts a deleted page back, unless it is there already. */
export function restorePage(document: ChartDocument, page: Page, index: number): ChartDocument {
	if (!canAddPage(document) || document.pages.some((other) => other.id === page.id)) {
		return document;
	}
	return { ...document, pages: document.pages.toSpliced(index, 0, page) };
}
