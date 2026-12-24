import { getShape } from '@chart/catalogue';
import { describe, expect, it } from 'vitest';
import { createEdge, createNode, createPage, nodeEndpoint } from '../model/create.ts';
import type { Id, Page, Point } from '../model/schema.ts';
import { swapShape } from './swapShape.ts';

const written = createNode({
	id: 'low',
	shape: 'general.rectangle',
	text: 'Orders\nservice',
	y: 400,
});
const other = createNode({ id: 'high', shape: 'general.rectangle' });
const line = createEdge({
	id: 'line',
	source: nodeEndpoint('high'),
	target: nodeEndpoint('low'),
});

function centreOf(page: Page, id: Id): Point | undefined {
	const node = page.nodes[id];
	return node && { x: node.x + node.width / 2, y: node.y + node.height / 2 };
}

describe('swapShape', () => {
	it('keeps written text, lines and size between shapes of the same kind', () => {
		const page = createPage({ nodes: { low: written, other }, edges: { line } });
		const next = swapShape(page, ['low'], 'general.rounded');
		expect(next.nodes.low).toEqual({ ...page.nodes.low, shape: 'general.rounded' });
		expect(next.edges).toBe(page.edges);
	});

	it('grows around its centre when the text would no longer fit', () => {
		const text = 'Has the payment been taken and the stock reserved for this order';
		const node = createNode({ id: 'a', shape: 'general.rectangle', text });
		const page = createPage({ nodes: { a: node } });
		const next = swapShape(page, ['a'], 'general.decision');
		expect(next.nodes.a?.height).toBeGreaterThan(node.height);
		expect(centreOf(next, 'a')).toEqual(centreOf(page, 'a'));
	});

	it('takes the usual size of the new shape only if nobody resized the old one', () => {
		const swap = (fields: object): object | undefined => {
			const node = createNode({ id: 'a', shape: 'general.rectangle', x: 100, y: 100, ...fields });
			return swapShape(createPage({ nodes: { a: node } }), ['a'], 'general.decision').nodes.a;
		};
		const { defaultWidth: width, defaultHeight: height } = getShape('general.decision');
		const { defaultWidth, defaultHeight } = getShape('general.rectangle');
		expect(swap({})).toMatchObject({
			width,
			height,
			x: 100 + (defaultWidth - width) / 2,
			y: 100 + (defaultHeight - height) / 2,
		});
		expect(swap({ width: 300 })).toMatchObject({ width: 300, height: defaultHeight, x: 100 });
	});

	it('keeps a container around what is inside it', () => {
		const page = createPage({
			nodes: {
				vpc: createNode({ id: 'vpc', shape: 'aws.vpc' }),
				a: createNode({ id: 'a', shape: 'aws.lambda', parentId: 'vpc' }),
			},
		});
		const next = swapShape(page, ['vpc'], 'aws.private-subnet').nodes.vpc;
		expect(next).toMatchObject({ width: page.nodes.vpc?.width, height: page.nodes.vpc?.height });
	});

	it('replaces a name nobody chose', () => {
		const page = createPage({ nodes: { a: createNode({ id: 'a', shape: 'general.person' }) } });
		expect(swapShape(page, ['a'], 'general.terminator').nodes.a?.text).toBe('Start');
		expect(swapShape(page, ['a'], 'general.rectangle').nodes.a?.text).toBe('User');
	});

	it('keeps the centre when a frame becomes a shape, and lets go of what was inside', () => {
		const page = createPage({
			nodes: {
				frame: createNode({ id: 'frame', shape: 'general.container', width: 400, height: 300 }),
				inside: createNode({ id: 'inside', shape: 'general.rectangle', parentId: 'frame' }),
			},
		});
		const next = swapShape(page, ['frame'], 'general.rectangle');
		expect(centreOf(next, 'frame')).toEqual({ x: 200, y: 150 });
		expect(next.nodes.frame?.width).toBe(140);
		expect(next.nodes.inside?.parentId).toBeNull();
	});

	it('leaves locked shapes alone', () => {
		const page = createPage({
			nodes: { a: createNode({ id: 'a', shape: 'general.person', locked: true }) },
		});
		expect(swapShape(page, ['a'], 'general.cloud')).toBe(page);
	});
});
