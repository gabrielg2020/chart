import { Shapes } from '@chart/catalogue';
import { describe, expect, it } from 'vitest';
import { createEdge, createNode, createPage } from '../model/create.ts';
import type { ChartEdge, ChartNode, Page } from '../model/schema.ts';
import type { EdgeRoute } from '../routing/types.ts';
import { nodeOuterRect, nodeRect, pageBounds } from './bounds.ts';
import { nodeTextLayout } from './nodeText.ts';
import { rectContainsRect } from './rect.ts';
import { layoutTable } from './table.ts';
import { nodeSizeForText } from './textFit.ts';

function pageOf(nodes: ChartNode[], edges: ChartEdge[] = []): Page {
	return createPage({
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	});
}

describe('nodeOuterRect', () => {
	it('takes in the text under a person, centred and below the picture', () => {
		const node = createNode({ shape: 'general.person', x: 100, y: 50, text: 'A regular visitor' });
		const outer = nodeOuterRect(node);
		expect(outer.y).toBe(50);
		expect(outer.y + outer.height).toBeGreaterThan(50 + node.height + 15);
		expect(outer.x + outer.width / 2).toBeCloseTo(100 + node.width / 2);
		expect(outer.width).toBeGreaterThan(node.width);
	});

	it('is the rectangle itself for a shape, and for a person without text', () => {
		for (const node of [
			createNode({ shape: 'general.rectangle', text: 'Long text '.repeat(40) }),
			createNode({ shape: 'general.person', text: '  ' }),
		]) {
			expect(nodeOuterRect(node)).toEqual(nodeRect(node));
		}
	});
});

describe('pageBounds', () => {
	it('is null for an empty page', () => {
		expect(pageBounds(createPage())).toBeNull();
	});

	it('takes in text that runs over the edges of its shape', () => {
		const node = createNode({ shape: 'general.rectangle', text: 'word '.repeat(80) });
		const bounds = pageBounds(pageOf([node]));
		expect(bounds?.height).toBeGreaterThan(node.height * 2);
	});

	it('takes in the bends of a curve and the text on a line', () => {
		const edge = createEdge({
			source: { type: 'point', x: 0, y: 0 },
			target: { type: 'point', x: 100, y: 0 },
			text: 'Sends the signed waitlist link',
		});
		const route: EdgeRoute = {
			points: [
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			],
			path: 'M0 0C0 -90.5 100 1.2e2 100 0',
			labelPoint: { x: 50, y: 0 },
			startDirection: { x: 0, y: 1 },
			endDirection: { x: 0, y: -1 },
			sourceSide: null,
			targetSide: null,
		};
		const bounds = pageBounds(pageOf([], [edge]), new Map([[edge.id, route]]));
		expect(bounds?.y).toBeLessThanOrEqual(-90.5);
		expect((bounds?.y ?? 0) + (bounds?.height ?? 0)).toBeGreaterThanOrEqual(120);
		expect(bounds?.x).toBeLessThan(-20);
	});
});

describe('layoutTable', () => {
	const font = { fontSize: 13, bold: false, italic: false };
	const table = (text: string, height = 132): ReturnType<typeof layoutTable> =>
		layoutTable(createNode({ shape: 'general.table', text, height }), font);

	it('splits names from types but leaves other colons alone', () => {
		const { rows } = table(
			[
				'Class',
				'id: uuid',
				'+ save(chart: Chart): void',
				'std::string',
				'see https://a.b',
				'---',
			].join('\n'),
			400,
		);
		expect(rows.map(({ kind, name, detail }) => [kind, name, detail])).toEqual([
			['row', 'id', 'uuid'],
			['row', '+ save(chart: Chart)', 'void'],
			['row', 'std::string', ''],
			['row', 'see https://a.b', ''],
			['divider', '', ''],
		]);
	});

	it('stays inside its rectangle at any height and says how many rows are hidden', () => {
		const text = ['big', ...Array.from({ length: 12 }, (_, index) => `column_${index}: text`)].join(
			'\n',
		);
		for (let height = 10; height < 600; height += 13) {
			const { rows, header } = table(text, height);
			const bottom = Math.max(header.y + header.height, ...rows.map((row) => row.y + row.height));
			expect(bottom).toBeLessThanOrEqual(height + 0.51);
		}
		expect(table(text, 132).rows.at(-1)).toMatchObject({ kind: 'more', name: '+ 8 more' });
	});
});

describe('nodeSizeForText', () => {
	it('grows every outline until its text fits', () => {
		const text = 'Checks the waitlist signature, then forwards the request to the right region';
		for (const shape of Shapes) {
			if (shape.kind !== 'shape' || ['person', 'table'].includes(shape.geometry)) continue;
			const node = createNode({ shape: shape.id, text });
			const { area, covers } = nodeTextLayout({ ...node, ...nodeSizeForText(node) });
			expect(covers, shape.id).not.toBeNull();
			if (covers) {
				const room = {
					...area,
					x: area.x - 1,
					y: area.y - 1,
					width: area.width + 2,
					height: area.height + 2,
				};
				expect(rectContainsRect(room, covers), shape.id).toBe(true);
			}
		}
	});

	it('shows every row of a table', () => {
		const text = ['t', ...Array.from({ length: 20 }, (_, index) => `column_${index}: text`)].join(
			'\n',
		);
		const node = createNode({ shape: 'general.table', text });
		const { rows } = layoutTable({ ...node, ...nodeSizeForText(node) }, nodeTextLayout(node).font);
		expect(rows).toHaveLength(20);
	});
});
