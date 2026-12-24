import { nodeEndpoint } from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { addConnectedShape, attachmentAt } from './connect.ts';
import { box, container, pageOf } from './testPages.ts';

const page = pageOf([container('c', 0, 0), box('a', 100, 100, { width: 200, height: 100 })]);

describe('attachmentAt', () => {
	it('joins the whole shape from its middle', () => {
		expect(attachmentAt(page, { x: 200, y: 150 }, 1).endpoint).toEqual(nodeEndpoint('a'));
	});

	it('joins a side near the edge, and its middle when close to that', () => {
		expect(attachmentAt(page, { x: 297, y: 120 }, 1).endpoint).toEqual(
			nodeEndpoint('a', 'right', 0.2),
		);
		expect(attachmentAt(page, { x: 297, y: 153 }, 1).endpoint).toEqual(nodeEndpoint('a', 'right'));
	});

	it('only joins a container at its border', () => {
		expect(attachmentAt(page, { x: 50, y: 250 }, 1).endpoint).toMatchObject({ type: 'point' });
		expect(attachmentAt(page, { x: 3, y: 250 }, 1).endpoint).toMatchObject({
			nodeId: 'c',
			side: 'left',
		});
	});

	it('leaves the end loose on empty canvas', () => {
		expect(attachmentAt(page, { x: 700.4, y: 20 }, 1)).toEqual({
			endpoint: { type: 'point', x: 700, y: 20 },
			target: null,
		});
	});
});

describe('addConnectedShape', () => {
	const ids = { node: 'new', edge: 'line' };

	it('puts the near side of the new shape where the line was dropped, level with the first', () => {
		const next = addConnectedShape(
			page,
			nodeEndpoint('a', 'right'),
			{ x: 500, y: 160 },
			'general.rectangle',
			ids,
		);
		const added = next.nodes.new;
		expect(added?.x).toBe(500);
		expect((added?.y ?? 0) + (added?.height ?? 0) / 2).toBe(150);
		expect(next.edges.line).toMatchObject({ source: { nodeId: 'a' }, target: { nodeId: 'new' } });
	});

	it('works leftwards too', () => {
		const at = { x: -300, y: 150 };
		const next = addConnectedShape(page, nodeEndpoint('a', 'left'), at, 'general.rectangle', ids);
		const added = next.nodes.new;
		expect((added?.x ?? 0) + (added?.width ?? 0)).toBe(-300);
	});
});
