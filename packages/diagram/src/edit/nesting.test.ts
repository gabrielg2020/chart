import { describe, expect, it } from 'vitest';
import { createNode, createPage } from '../model/create.ts';
import type { ChartNode, Page } from '../model/schema.ts';
import { settleNodes } from './nesting.ts';

function frame(id: string, inset: number, fields: Partial<ChartNode> = {}): ChartNode {
	const side = 10_000 - 2 * inset;
	const rect = { x: inset, y: inset, width: side, height: side };
	return createNode({ id, shape: 'general.container', ...rect, ...fields });
}

function pageOf(nodes: ChartNode[]): Page {
	return createPage({ nodes: Object.fromEntries(nodes.map((node) => [node.id, node])) });
}

describe('settleNodes', () => {
	it('puts thousands of frames into one another without delay', () => {
		const frames = Array.from({ length: 2_000 }, (_, index) => frame(`f${index}`, index));
		const started = performance.now();
		const { nodes } = settleNodes(pageOf(frames), frames);
		expect(performance.now() - started).toBeLessThan(1_000);
		expect(nodes.f0?.parentId).toBeNull();
		for (const index of [1, 1_000, 1_999]) {
			expect(nodes[`f${index}`]?.parentId).toBe(`f${index - 1}`);
		}
	});

	it('goes by what each frame is in after the move, not before it', () => {
		// `low` starts out nested further down than `high`, and moves up beside it.
		const page = pageOf([
			frame('outer', 0),
			frame('high', 100, { z: 5, parentId: 'outer' }),
			frame('away', 0, { x: 50_000 }),
			frame('in-away', 0, { x: 50_010, y: 10, width: 9_900, height: 9_900, parentId: 'away' }),
			frame('low', 200, { z: 1, parentId: 'in-away' }),
			createNode({ id: 'leaf', shape: 'general.rectangle', x: 5_000, y: 5_000 }),
		]);
		const { nodes } = settleNodes(page, [page.nodes.low, page.nodes.leaf] as ChartNode[]);
		expect(nodes.low?.parentId).toBe('high');
		expect(nodes.leaf?.parentId).toBe('low');
	});
});
