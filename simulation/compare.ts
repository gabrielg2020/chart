import {
	type ChartDocument,
	ChartDocumentSchema,
	type ChartNode,
	type Id,
	type Page,
} from '@chart/diagram';

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function shorten(value: unknown): string {
	return (JSON.stringify(value) ?? 'nothing').slice(0, 80);
}

/** Where two values first differ, in words, or null when they are the same. */
export function firstDifference(actual: unknown, expected: unknown, path = ''): string | null {
	if (actual === expected) return null;
	if (!isObject(actual) || !isObject(expected)) {
		return `${path || 'all of it'} is ${shorten(actual)} instead of ${shorten(expected)}`;
	}
	for (const key of new Set([...Object.keys(actual), ...Object.keys(expected)])) {
		const difference = firstDifference(actual[key], expected[key], `${path}/${key}`);
		if (difference) return difference;
	}
	return null;
}

function parentFault(page: Page, start: ChartNode): string | null {
	const seen = new Set<Id>();
	for (let node = start; node.parentId !== null; ) {
		if (seen.has(node.id)) return `${start.id} is in a loop of containers`;
		seen.add(node.id);
		const parent = page.nodes[node.parentId];
		if (!parent) return `${node.id} is in a container that is not there`;
		node = parent;
	}
	return null;
}

function lineFaults(page: Page): string[] {
	return Object.values(page.edges)
		.filter(({ source, target }) =>
			[source, target].some((end) => end.type === 'node' && !(end.nodeId in page.nodes)),
		)
		.map((edge) => `line ${edge.id} joins a shape that is not there`);
}

/** Everything that no chart may ever contain, whoever changed it and in whatever order. */
export function faultsIn(document: ChartDocument): string[] {
	const pageIds = document.pages.map((page) => page.id);
	const faults = new Set(pageIds).size === pageIds.length ? [] : ['two pages share an id'];
	for (const page of document.pages) {
		faults.push(...lineFaults(page));
		for (const node of Object.values(page.nodes)) faults.push(parentFault(page, node) ?? '');
	}
	const parsed = ChartDocumentSchema.safeParse(document);
	if (!parsed.success) faults.push(parsed.error.message);
	return faults.filter((fault) => fault !== '');
}
