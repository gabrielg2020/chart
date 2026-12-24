import { describe, expect, it } from 'vitest';
import { createDocument, createEdge, createNode, createPage, nodeEndpoint } from './create.ts';
import { applyOperations, diffDocuments } from './operations.ts';
import {
	type ChartDocument,
	ChartDocumentSchema,
	IdSchema,
	OperationSchema,
	type Page,
} from './schema.ts';

function samplePage(): Page {
	const vpc = createNode({ id: 'vpc', shape: 'general.container' });
	const api = createNode({ id: 'api', shape: 'general.rectangle', parentId: 'vpc' });
	const db = createNode({ id: 'db', shape: 'general.database', style: { fill: 'blue' } });
	const line = createEdge({ id: 'line', source: nodeEndpoint('api'), target: nodeEndpoint('db') });
	return createPage({ id: 'page', nodes: { vpc, api, db }, edges: { line } });
}

function sampleDocument(): ChartDocument {
	return createDocument([samplePage()]);
}

function firstPage(document: ChartDocument): Page {
	return document.pages[0] as Page;
}

describe('applyOperations', () => {
	it('merges style and removes a field set to null', () => {
		const next = applyOperations(sampleDocument(), [
			{ type: 'patchNode', pageId: 'page', id: 'db', patch: { style: { fill: null, bold: true } } },
		]);
		expect(firstPage(next).nodes.db?.style).toEqual({ bold: true });
	});

	it('removes the lines of a removed shape and lifts out what was inside it', () => {
		const withoutDb = applyOperations(sampleDocument(), [
			{ type: 'removeNode', pageId: 'page', id: 'db' },
			{ type: 'removeNode', pageId: 'page', id: 'vpc' },
		]);
		expect(firstPage(withoutDb).edges).toEqual({});
		expect(firstPage(withoutDb).nodes.api?.parentId).toBeNull();
	});

	it('breaks a loop of parents', () => {
		const next = applyOperations(sampleDocument(), [
			{ type: 'patchNode', pageId: 'page', id: 'vpc', patch: { parentId: 'api' } },
		]);
		const { vpc, api } = firstPage(next).nodes;
		expect([vpc?.parentId, api?.parentId]).toContain(null);
	});

	it('skips an operation on something that is gone', () => {
		const document = sampleDocument();
		const next = applyOperations(document, [
			{ type: 'patchNode', pageId: 'page', id: 'gone', patch: { x: 5 } },
			{ type: 'removeEdge', pageId: 'elsewhere', id: 'line' },
		]);
		expect(next).toEqual(document);
	});

	it('leaves the original untouched', () => {
		const document = sampleDocument();
		const copy = structuredClone(document);
		applyOperations(document, [
			{ type: 'patchNode', pageId: 'page', id: 'api', patch: { x: 99 } },
			{ type: 'removeNode', pageId: 'page', id: 'db' },
		]);
		expect(document).toEqual(copy);
	});

	it('never removes the last page', () => {
		const next = applyOperations(sampleDocument(), [{ type: 'removePage', pageId: 'page' }]);
		expect(next.pages).toHaveLength(1);
	});
});

describe('diffDocuments', () => {
	const changes: [name: string, change: (page: Page) => Page][] = [
		[
			'moving a shape',
			(page) => ({ ...page, nodes: { ...page.nodes, api: { ...page.nodes.api, x: 40 } as never } }),
		],
		[
			'clearing a style',
			(page) => ({
				...page,
				nodes: { ...page.nodes, db: { ...page.nodes.db, style: {} } as never },
			}),
		],
		[
			'removing a container and keeping its contents',
			(page) => {
				const { vpc: _, ...nodes } = page.nodes;
				return { ...page, nodes: { ...nodes, api: { ...nodes.api, parentId: null } as never } };
			},
		],
		[
			'removing a shape and its line',
			(page) => {
				const { db: _, ...nodes } = page.nodes;
				return { ...page, nodes, edges: {} };
			},
		],
		[
			'adding a parent and moving into it',
			(page) => ({
				...page,
				nodes: {
					...page.nodes,
					subnet: createNode({ id: 'subnet', shape: 'general.container', parentId: 'vpc' }),
					api: { ...page.nodes.api, parentId: 'subnet' } as never,
				},
			}),
		],
	];

	it.each(changes)('round-trips %s, forwards and back', (_name, change) => {
		const from = sampleDocument();
		const to = createDocument([change(firstPage(from))]);
		const forwards = diffDocuments(from, to);
		expect(forwards.length).toBeGreaterThan(0);
		for (const operation of forwards) expect(OperationSchema.parse(operation)).toEqual(operation);
		expect(applyOperations(from, forwards)).toEqual(to);
		expect(applyOperations(to, diffDocuments(to, from))).toEqual(from);
	});

	it('round-trips added, removed and reordered pages', () => {
		const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => createPage({ id, name: id })) as [
			Page,
			Page,
			Page,
			Page,
		];
		const from = createDocument([a, b, c]);
		const to = createDocument([c, d, a]);
		expect(applyOperations(from, diffDocuments(from, to))).toEqual(to);
		expect(applyOperations(to, diffDocuments(to, from))).toEqual(from);
	});

	it('sends only the fields that changed', () => {
		const from = sampleDocument();
		const page = firstPage(from);
		const db = { ...page.nodes.db, x: 12, style: { fill: 'blue', bold: true } } as never;
		const to = createDocument([{ ...page, nodes: { ...page.nodes, db } }]);
		expect(diffDocuments(from, to)).toEqual([
			{ type: 'patchNode', pageId: 'page', id: 'db', patch: { x: 12, style: { bold: true } } },
		]);
	});
});

describe('ChartDocumentSchema', () => {
	it.each(['__proto__', 'constructor', 'toString', 'a b', ''])('refuses the id "%s"', (id) => {
		expect(IdSchema.safeParse(id).success).toBe(false);
	});

	it('accepts a document built with the helpers', () => {
		expect(ChartDocumentSchema.parse(sampleDocument())).toEqual(sampleDocument());
	});

	it.each(['javascript:alert(1)', 'data:text/html,x', ' https://a.b'])(
		'refuses the link %s',
		(link) => {
			const document = sampleDocument();
			(firstPage(document).nodes.api as { link: string }).link = link;
			expect(ChartDocumentSchema.safeParse(document).success).toBe(false);
		},
	);
});
