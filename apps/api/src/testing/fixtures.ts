import type { Actor } from '@chart/contract';
import {
	type ChartDocument,
	createDocument,
	createEdge,
	createNode,
	createPage,
	type Id,
	nodeEndpoint,
	type Page,
} from '@chart/diagram';
import type { DatabaseConnection } from '../database/index.ts';
import { ChartService } from '../services/charts.ts';
import { openTestDatabase } from './database.ts';

export const TestPublicUrl = 'http://localhost:5174';
export const Agent: Actor = { kind: 'agent', name: 'Claude Code' };
export const OtherAgent: Actor = { kind: 'agent', name: 'Cursor' };

/** A clock that only moves when told to. */
export class TestClock {
	private time = Date.parse('2026-12-24T09:00:00.000Z');

	readonly now = (): Date => new Date(this.time);

	advanceMinutes(minutes: number): void {
		this.time += minutes * 60_000;
	}
}

export interface TestServices {
	connection: DatabaseConnection;
	clock: TestClock;
	charts: ChartService;
}

export function createTestServices(): TestServices {
	const connection = openTestDatabase();
	const clock = new TestClock();
	const charts = new ChartService({
		db: connection.db,
		publicUrl: TestPublicUrl,
		clock: clock.now,
	});
	return { connection, clock, charts };
}

export function firstPage(document: ChartDocument): Page {
	const [page] = document.pages;
	if (!page) throw new TypeError('A chart always has a page');
	return page;
}

/** Shapes in rows of 25, each joined to the one before. */
export function createLargeDocument(shapes: number): ChartDocument {
	const page = createPage();
	let previous: Id | null = null;
	for (let index = 0; index < shapes; index += 1) {
		const node = createNode({
			shape: 'general.rectangle',
			x: (index % 25) * 160,
			y: Math.floor(index / 25) * 120,
			text: `Service ${index}`,
		});
		page.nodes[node.id] = node;
		if (previous) {
			const edge = createEdge({ source: nodeEndpoint(previous), target: nodeEndpoint(node.id) });
			page.edges[edge.id] = edge;
		}
		previous = node.id;
	}
	return createDocument([page]);
}

/** Adds one shape to the first page, as an edit someone might make. */
export function withShape(document: ChartDocument, text: string): ChartDocument {
	const page = firstPage(document);
	const node = createNode({ shape: 'general.rectangle', text });
	return {
		...document,
		pages: [{ ...page, nodes: { ...page.nodes, [node.id]: node } }, ...document.pages.slice(1)],
	};
}

export function shapeTexts(document: ChartDocument): string[] {
	return document.pages.flatMap((page) => Object.values(page.nodes).map((node) => node.text));
}
