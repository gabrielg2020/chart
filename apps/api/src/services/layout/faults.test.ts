import {
	type ChartEdge,
	type ChartNode,
	createEdge,
	createNode,
	createPage,
	nodeEndpoint,
	type Page,
} from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { countFaults } from './faults.ts';

function box(id: string, x: number, y: number): ChartNode {
	return createNode({ id, shape: 'general.rectangle', x, y, width: 80, height: 40 });
}

function pageOf(
	nodes: ChartNode[],
	lines: [from: string, to: string, extra?: Partial<ChartEdge>][],
): Page {
	const edges = lines.map(([from, to, extra], index) =>
		createEdge({
			id: `line-${index}`,
			source: nodeEndpoint(from),
			target: nodeEndpoint(to),
			routing: 'straight',
			...extra,
		}),
	);
	return createPage({
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	});
}

describe('countFaults', () => {
	const square = [box('a', 0, 0), box('b', 400, 0), box('c', 0, 300), box('d', 400, 300)];

	it('finds nothing wrong with lines that keep to themselves', () => {
		expect(
			countFaults(
				pageOf(square, [
					['a', 'b', { text: 'one' }],
					['c', 'd', { text: 'two' }],
				]),
			),
		).toBe(0);
	});

	it('counts a crossing once, and texts that lie on each other there', () => {
		const crossing: [string, string][] = [
			['a', 'd'],
			['b', 'c'],
		];
		expect(countFaults(pageOf(square, crossing))).toBe(1);
		const labelled = crossing.map(([from, to]): [string, string, Partial<ChartEdge>] => [
			from,
			to,
			{ text: 'in the middle', labelPosition: 0.5 },
		]);
		expect(countFaults(pageOf(square, labelled))).toBeGreaterThan(1);
	});

	it('counts a line that runs over a shape it has nothing to do with', () => {
		const row = [box('a', 0, 0), box('between', 200, 0), box('b', 400, 0)];
		expect(countFaults(pageOf(row, [['a', 'b']]))).toBe(1);
	});
});
