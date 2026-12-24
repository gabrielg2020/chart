import { describe, expect, it } from 'vitest';
import { createEdge, createNode, createPage, nodeEndpoint } from '../model/create.ts';
import { ChartDocumentSchema, type Page } from '../model/schema.ts';
import { ConversionError } from './ConversionError.ts';
import { fromMermaid } from './mermaid.ts';
import { toMermaid } from './toMermaid.ts';

function readPage(source: string): Page {
	const { document } = fromMermaid(source);
	expect(ChartDocumentSchema.safeParse(document).error).toBeUndefined();
	return document.pages[0] as Page;
}

/** `A>B` for every line, by the ids of its ends. */
function linksOf(page: Page): string[] {
	return Object.values(page.edges).map(({ source, target }) =>
		[source, target].map((end) => (end.type === 'node' ? end.nodeId : '?')).join('>'),
	);
}

function shapesOf(page: Page): Record<string, string> {
	return Object.fromEntries(Object.values(page.nodes).map(({ id, shape }) => [id, shape]));
}

function errorFrom(source: string): ConversionError {
	try {
		fromMermaid(source);
	} catch (error) {
		if (error instanceof ConversionError) return error;
		throw error;
	}
	throw new Error('The source was accepted');
}

describe('fromMermaid with flowcharts', () => {
	it.each([
		['graph', 'down'],
		['graph TD', 'down'],
		['flowchart LR', 'right'],
		['flowchart RL', 'left'],
		['flowchart BT', 'up'],
		['flowchart TB;', 'down'],
	])('reads the direction of %j', (heading, direction) => {
		const result = fromMermaid(`${heading}\nA-->B`);
		expect(result.direction).toBe(direction);
		expect(linksOf(result.document.pages[0] as Page)).toEqual(['A>B']);
	});

	it('reads every kind of bracket and the named shapes', () => {
		const page = readPage(`flowchart LR
			a[Box] --> b(Round) --> c([Pill]) --> d[[Sub]] --> e[(Data)] --> f((Circle))
			g{Choice} --> h{{Six}} --> i[/In/] --> j[\\Manual/]
			k@{ shape: doc, label: "Report, final" }
			l@{ shape: no-such-shape }`);
		expect(shapesOf(page)).toMatchObject({
			a: 'general.rectangle',
			b: 'general.rounded',
			c: 'general.terminator',
			d: 'general.subprocess',
			e: 'general.database',
			f: 'general.ellipse',
			g: 'general.decision',
			h: 'general.hexagon',
			i: 'general.data',
			j: 'general.manual-operation',
			k: 'general.document',
			l: 'general.rectangle',
		});
		expect(page.nodes.k?.text).toBe('Report, final');
	});

	it('reads chains, several ends and every kind of line', () => {
		const page = readPage(`flowchart LR
			a & b --> c & d
			c -->|yes, please| e -- "quoted" --> f
			f -.-> g ==> h --- i <--> j --o k x--x l
			l ~~~ a`);
		expect(linksOf(page).join(' ')).toBe('a>c a>d b>c b>d c>e e>f f>g g>h h>i i>j j>k k>l');
		const [labelled, quoted, dotted, thick, open, both, circle] = Object.values(page.edges).slice(
			4,
		);
		expect([labelled?.text, quoted?.text]).toEqual(['yes, please', 'quoted']);
		expect(dotted?.style.strokeStyle).toBe('dashed');
		expect(thick?.style.strokeWidth).toBeGreaterThan(1.5);
		expect(open?.endMarker).toBe('none');
		expect([both?.startMarker, both?.endMarker]).toEqual(['arrow', 'arrow']);
		expect(circle?.endMarker).toBe('circle');
	});

	it('puts nested subgraphs into each other', () => {
		const page = readPage(`flowchart TB
			subgraph outer [Outer frame]
				a --> b
				subgraph inner["Inner (frame)"]
					direction LR
					c
				end
			end
			b --> c --> d`);
		expect(page.nodes.outer).toMatchObject({ text: 'Outer frame', parentId: null });
		expect(page.nodes.inner).toMatchObject({ text: 'Inner (frame)', parentId: 'outer' });
		const parents = ['a', 'b', 'c', 'd'].map((id) => page.nodes[id]?.parentId);
		expect(parents).toEqual(['outer', 'outer', 'inner', null]);
	});

	it('reads colours, comments, front matter and marked up text', () => {
		const page = readPage(`---
title: Orders
---
%%{init: {"theme": "dark"}}%%
flowchart LR
	%% nothing here
	a["First<br/>second #quot;line#quot;"]:::hot --> b["\`**Bold** words\`"]
	classDef hot,cold fill:#ff9966,stroke:rgb(1, 2, 3)
	class b cold
	style b stroke-dasharray: 5 5
	linkStyle default stroke:#00ff00
	linkStyle 0 stroke:#0000ff`);
		expect(page.name).toBe('Orders');
		expect(page.nodes.a).toMatchObject({
			text: 'First\nsecond "line"',
			style: { fill: '#ff9966', stroke: '#010203' },
		});
		expect(page.nodes.b).toMatchObject({
			text: 'Bold words',
			style: { fill: '#ff9966', strokeStyle: 'dashed' },
		});
		expect(Object.values(page.edges)[0]?.style.stroke).toBe('#0000ff');
	});

	it('uses an icon only when the name can mean nothing else', () => {
		const page = readPage(`flowchart LR
			a[AWS Lambda] --> b[(DynamoDB)] --> c[Cloud Run]
			d[Queue] --> e[Lambda expression] --> f{Lambda}`);
		expect(shapesOf(page)).toEqual({
			a: 'aws.lambda',
			b: 'aws.dynamodb',
			c: 'gcp.cloud-run',
			d: 'general.rectangle',
			e: 'general.rectangle',
			f: 'general.decision',
		});
	});

	it('leaves out a line it cannot read, along with the shapes only that line named', () => {
		const { document, warnings } = fromMermaid(
			'flowchart LR\nA --> B\nthis is not valid\nC --> D[never closed\nB --> C',
		);
		expect(Object.keys(document.pages[0]?.nodes ?? {})).toEqual(['A', 'B', 'C']);
		expect(warnings.join(' ')).toMatch(/line.* 3.*line.* 4/i);
	});

	it('takes ids that every object has', () => {
		const page = readPage('flowchart LR\nconstructor --> __proto__ --> toString');
		const texts = Object.values(page.nodes).map(({ text }) => text);
		expect(texts).toEqual(['constructor', '__proto__', 'toString']);
		expect(Object.keys(page.edges)).toHaveLength(2);
	});
});

describe('fromMermaid with entity relationship diagrams', () => {
	it('reads tables and the marks at both ends', () => {
		const { document, direction } = fromMermaid(`erDiagram
			direction LR
			CUSTOMER ||--o{ ORDER : places
			ORDER }|..|| "Delivery address" : "sent to"
			CUSTOMER {
				string   name PK "the name"
				varchar(255) email
			}`);
		const page = document.pages[0] as Page;
		expect(direction).toBe('right');
		const tables = Object.values(page.nodes);
		expect(tables.every(({ shape }) => shape === 'general.table')).toBe(true);
		expect(tables[0]?.text).toMatch(/^CUSTOMER\n.*name.*\n.*email/);
		expect(Object.values(page.edges)).toMatchObject([
			{ text: 'places', startMarker: 'one', endMarker: 'zero-or-many' },
			{
				text: 'sent to',
				startMarker: 'one-or-many',
				endMarker: 'one',
				style: { strokeStyle: 'dashed' },
			},
		]);
	});
});

describe('fromMermaid on what it cannot read', () => {
	it('names the kind of diagram and what is supported', () => {
		const error = errorFrom('sequenceDiagram\nA->>B: Hello');
		expect(error.code).toBe('MERMAID_UNSUPPORTED');
		expect(error.userMessage).toMatch(/sequence/i);
		expect(error.userMessage).toMatch(/flowchart/i);
	});

	it.each(['', '   \n\n', 'Hello there', '{"json": true}'])('refuses %j', (source) => {
		expect(errorFrom(source).code).toBe('MERMAID_INVALID');
	});

	it('refuses more shapes than a page can hold, and subgraphs nested out of all reason', () => {
		const many = Array.from({ length: 2_001 }, (_, index) => `n${index}`).join('\n');
		expect(errorFrom(`flowchart LR\n${many}`).code).toBe('MERMAID_TOO_LARGE');
		const deep = Array.from({ length: 51 }, (_, index) => `subgraph s${index}`).join('\n');
		expect(errorFrom(`flowchart LR\n${deep}`).code).toBe('MERMAID_TOO_LARGE');
	});

	/** Blank lines alone once took 17 seconds. */
	it.each([
		['blank lines', '\n'],
		['spaces', ' '],
		['spaced blank lines', ' \t\n'],
		['open brackets', '['],
		['open brackets on their own lines', 'A[\n'],
		['quotes', 'A["\n'],
		['one long word', '1'],
		['dashes', '-'],
		['open lines', 'A -- x\n'],
		['open descriptions', 'accDescr {\n'],
		['class lists', 'class A x,x,x,x\n'],
		['line styles', 'linkStyle default stroke:red\n'],
	])('gets through nearly a megabyte of %s in good time', (_, unit) => {
		const filler = unit.repeat(Math.floor(900_000 / unit.length));
		for (const source of [
			`flowchart LR\n${'A --> B\n'.repeat(3_900)}${filler}`,
			`erDiagram\nA ||--|| B : x\n${filler}`,
			`${filler}\nflowchart LR\nA --> B`,
		]) {
			const started = performance.now();
			try {
				fromMermaid(source);
			} catch (error) {
				expect(error).toBeInstanceOf(ConversionError);
			}
			expect(performance.now() - started).toBeLessThan(2_000);
		}
	});
});

describe('toMermaid', () => {
	const between = (
		id: string,
		from: string,
		to: string,
		extra: Partial<Parameters<typeof createEdge>[0]> = {},
	): ReturnType<typeof createEdge> =>
		createEdge({ id, source: nodeEndpoint(from), target: nodeEndpoint(to), ...extra });
	const nodes = [
		createNode({ id: 'cloud', shape: 'aws.cloud', text: 'AWS Cloud' }),
		createNode({ id: 'vpc', shape: 'aws.vpc', text: 'Main "net" [10.0/16]', parentId: 'cloud' }),
		createNode({
			id: 'api',
			shape: 'aws.lambda',
			text: 'API; v2 | "beta"\n<b>1.</b> #35;',
			parentId: 'vpc',
		}),
		createNode({ id: 'end', shape: 'general.rectangle', text: 'AWS Lambda' }),
		createNode({ id: 'subgraph', shape: 'general.decision', text: 'end' }),
	].map((node, index) => ({ ...node, x: index * 100 }));
	const edges = [
		between('e1', 'subgraph', 'api', { text: 'calls | "x" --> y' }),
		between('e2', 'api', 'end', { startMarker: 'arrow' }),
		between('e3', 'end', 'subgraph', { endMarker: 'none', style: { strokeStyle: 'dashed' } }),
		between('e4', 'subgraph', 'vpc'),
	];
	const page = createPage({
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	});

	it('writes what fromMermaid reads back as the same diagram', () => {
		const describePage = (from: Page): unknown => {
			const textOf = (id: string | null): string | null =>
				id === null ? null : (from.nodes[id]?.text ?? null);
			return {
				nodes: Object.values(from.nodes)
					.map(({ shape, text, parentId }) => JSON.stringify([shape, text, textOf(parentId)]))
					.sort(),
				edges: Object.values(from.edges)
					.map(({ source, target, text, startMarker, endMarker }) => {
						const ends = [source, target].map((end) =>
							end.type === 'node' ? textOf(end.nodeId) : null,
						);
						return JSON.stringify([...ends, text, startMarker, endMarker]);
					})
					.sort(),
			};
		};
		const { document, warnings } = fromMermaid(toMermaid(page));
		expect(warnings).toEqual([]);
		expect(describePage(document.pages[0] as Page)).toEqual(describePage(page));
	});

	it('is plain enough for a person to read', () => {
		const simple = createPage({
			nodes: {
				a: createNode({ id: 'a', shape: 'general.rectangle', text: 'Start' }),
				b: createNode({ id: 'b', shape: 'general.decision', text: 'Ready?', x: 300 }),
			},
			edges: { e: between('e', 'a', 'b', { text: 'go' }) },
		});
		const lines = toMermaid(simple)
			.split('\n')
			.map((line) => line.trim())
			.filter(Boolean);
		expect(lines).toHaveLength(4);
		expect(lines[0]).toBe('flowchart LR');
		expect(lines[3]).toMatch(/^a -->\|"?go"?\| b$/);
	});
});
