import type { ElkNode } from 'elkjs/lib/elk.bundled.js';
import { describe, expect, it } from 'vitest';
import { runElk } from './elk.ts';
import { LayoutError } from './errors.ts';

const pair: ElkNode = {
	id: 'root',
	layoutOptions: { 'elk.algorithm': 'layered' },
	children: [
		{ id: 'a', width: 40, height: 40 },
		{ id: 'b', width: 40, height: 40 },
	],
	edges: [{ id: 'line', sources: ['a'], targets: ['b'] }],
};

describe('runElk', () => {
	it('reports a failure in a few words, without the source of the layout engine', async () => {
		// ELK refuses this option on a graph inside a graph, and shows its own source when it does.
		const nested: ElkNode = {
			id: 'root',
			layoutOptions: { 'elk.algorithm': 'layered', 'elk.hierarchyHandling': 'INCLUDE_CHILDREN' },
			children: [
				{
					...pair,
					id: 'inner',
					layoutOptions: { 'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES' },
				},
				{ id: 'c', width: 40, height: 40 },
			],
			edges: [{ id: 'across', sources: ['a'], targets: ['c'] }],
		};
		const failure = await runElk(nested).catch((error: unknown) => error);
		expect(failure).toBeInstanceOf(LayoutError);
		expect((failure as LayoutError).message.length).toBeLessThan(400);
		expect((failure as LayoutError).userMessage).toContain('could not be arranged');
		expect((await runElk(pair)).children).toHaveLength(2);
	});
});
