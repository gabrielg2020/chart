import type { ChartDocument, ChartEdge, ChartNode, Id, Page, Point } from '@chart/diagram';

export interface FoundElement {
	pageId: Id;
	id: Id;
	/** The words around the match, for showing where it was found. */
	excerpt: string;
	foundIn: 'text' | 'notes' | 'property' | 'link';
}

const excerptPadding = 28;

function simplify(value: string): string {
	return value
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase();
}

function excerptAround(value: string, needle: string): string {
	const flat = value.replace(/\s+/g, ' ').trim();
	const at = simplify(flat).indexOf(needle);
	const from = Math.max(0, at - excerptPadding);
	const to = Math.min(flat.length, Math.max(0, at) + needle.length + excerptPadding);
	return `${from > 0 ? '…' : ''}${flat.slice(from, to)}${to < flat.length ? '…' : ''}`;
}

function matchElement(
	element: ChartNode | ChartEdge,
	needle: string,
): Omit<FoundElement, 'pageId' | 'id'> | null {
	const matches = (value: string): boolean => simplify(value.replace(/\s+/g, ' ')).includes(needle);
	if (matches(element.text)) {
		return { foundIn: 'text', excerpt: excerptAround(element.text, needle) };
	}
	if ('properties' in element) {
		for (const [name, value] of Object.entries(element.properties)) {
			if (matches(name) || matches(value)) {
				return { foundIn: 'property', excerpt: excerptAround(`${name}: ${value}`, needle) };
			}
		}
	}
	if (matches(element.notes)) {
		return { foundIn: 'notes', excerpt: excerptAround(element.notes, needle) };
	}
	if (element.link && matches(element.link)) {
		return { foundIn: 'link', excerpt: excerptAround(element.link, needle) };
	}
	return null;
}

function endPoint(page: Page, end: ChartEdge['source']): Point {
	if (end.type === 'point') return end;
	const node = page.nodes[end.nodeId];
	return node ? { x: node.x + node.width / 2, y: node.y + node.height / 2 } : { x: 0, y: 0 };
}

/** Roughly where something is, good enough to order results and to centre the view on. */
export function elementCentre(page: Page, id: Id): Point | null {
	const node = page.nodes[id];
	if (node) return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
	const edge = page.edges[id];
	if (!edge) return null;
	const from = endPoint(page, edge.source);
	const to = endPoint(page, edge.target);
	return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
}

/**
 * Everything that contains the words, page by page and top to bottom, starting with `firstPageId`
 * so the page on screen comes before the others.
 */
export function findElements(
	document: ChartDocument,
	query: string,
	firstPageId?: Id,
): FoundElement[] {
	const needle = simplify(query.replace(/\s+/g, ' ').trim());
	if (needle === '') return [];
	const start = Math.max(
		0,
		document.pages.findIndex((page) => page.id === firstPageId),
	);
	const pages = [...document.pages.slice(start), ...document.pages.slice(0, start)];
	return pages.flatMap((page) =>
		[...Object.values(page.nodes), ...Object.values(page.edges)]
			.flatMap((element) => {
				const match = matchElement(element, needle);
				if (!match) return [];
				const centre = elementCentre(page, element.id) ?? { x: 0, y: 0 };
				return [{ found: { pageId: page.id, id: element.id, ...match }, centre }];
			})
			.sort((a, b) => a.centre.y - b.centre.y || a.centre.x - b.centre.x)
			.map(({ found }) => found),
	);
}
