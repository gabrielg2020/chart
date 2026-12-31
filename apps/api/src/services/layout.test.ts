import { readFileSync } from 'node:fs';
import type { LayoutDirection } from '@chart/contract';
import {
	type ChartEdge,
	type ChartNode,
	createEdge,
	createNode,
	createPage,
	edgeTextSize,
	fromDrawio,
	nodeEndpoint,
	nodeOuterRect,
	nodeRect,
	type Page,
	type Rect,
	rectCentre,
	rectContainsRect,
	rectsOverlap,
	unionRects,
} from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { countFaults } from './layout/faults.ts';
import { layoutPage } from './layout.ts';

type NodeInput = Partial<ChartNode> & { id: string; shape: string };

function pageOf(
	nodes: NodeInput[],
	lines: [from: string, to: string, extra?: Partial<ChartEdge>][],
): Page {
	return createPage({
		nodes: Object.fromEntries(nodes.map((node) => [node.id, createNode(node)])),
		edges: Object.fromEntries(
			lines.map(([from, to, extra], index) => {
				const id = `line-${index}`;
				const ends = { source: nodeEndpoint(from), target: nodeEndpoint(to) };
				return [id, createEdge({ id, ...ends, ...extra })];
			}),
		),
	});
}

/** Two regions, one with a network and subnets inside, and lines that cross every frame. */
function twoRegions(): Page {
	return pageOf(
		[
			{ id: 'visitor', shape: 'general.person', text: 'Visitor' },
			{ id: 'edge', shape: 'aws.region', text: 'us-east-1' },
			{ id: 'home', shape: 'aws.region', text: 'eu-west-1' },
			{ id: 'cdn', shape: 'aws.cloudfront', text: 'CloudFront\nexample.org', parentId: 'edge' },
			{ id: 'firewall', shape: 'aws.waf', text: 'WAF', parentId: 'edge' },
			{ id: 'vpc', shape: 'aws.vpc', text: 'Main network', parentId: 'home' },
			{ id: 'private', shape: 'aws.private-subnet', text: 'Private', parentId: 'vpc' },
			{ id: 'api', shape: 'aws.lambda', text: 'API', parentId: 'private' },
			{
				id: 'data',
				shape: 'aws.rds',
				text: 'Orders database with a long name',
				parentId: 'private',
			},
			{ id: 'files', shape: 'aws.s3', text: 'Files', parentId: 'home' },
			{ id: 'logs', shape: 'aws.cloudwatch', text: 'Logs', parentId: 'home' },
			{ id: 'roles', shape: 'aws.iam', text: 'Roles', parentId: 'home' },
			{ id: 'inbox', shape: 'general.rectangle', text: 'Inbox' },
		],
		[
			['visitor', 'cdn', { text: 'HTTPS' }],
			['firewall', 'cdn'],
			['cdn', 'api', { text: '/api/*' }],
			['cdn', 'files'],
			['api', 'data', { text: 'reads and writes' }],
			['data', 'api', { text: 'changes' }],
			['api', 'inbox'],
			['edge', 'home'],
			['home', 'api'],
		],
	);
}

function faultsIn(page: Page): string[] {
	const nodes = Object.values(page.nodes);
	return nodes.flatMap((node) => {
		const parent = node.parentId === null ? undefined : page.nodes[node.parentId];
		const isOutside = parent && !rectContainsRect(nodeRect(parent), nodeOuterRect(node));
		const overlapped = nodes.filter(
			(other) =>
				other.id > node.id &&
				other.parentId === node.parentId &&
				rectsOverlap(nodeOuterRect(node), nodeOuterRect(other)),
		);
		return [
			...(isOutside ? [`${node.id} sticks out of ${parent.id}`] : []),
			...overlapped.map((other) => `${node.id} overlaps ${other.id}`),
		];
	});
}

function centreOf(page: Page, id: string): { x: number; y: number } {
	return rectCentre(nodeRect(page.nodes[id] as ChartNode));
}

function placesOf(page: Page): Record<string, Rect> {
	return Object.fromEntries(Object.values(page.nodes).map((node) => [node.id, nodeRect(node)]));
}

// A thread takes about a second to start from source, and longer while other tests run.
describe('layoutPage', { timeout: 30_000 }, () => {
	it.each<LayoutDirection>(['right', 'down', 'left', 'up'])(
		'arranges nested containers joined by lines, flowing %s, and gives the same page again',
		async (direction) => {
			const page = await layoutPage(twoRegions(), { direction, spacing: 'normal' });
			expect(faultsIn(page)).toEqual([]);

			const axis = direction === 'right' || direction === 'left' ? 'x' : 'y';
			const sign = direction === 'right' || direction === 'down' ? 1 : -1;
			const along = (id: string): number => centreOf(page, id)[axis] * sign;
			expect(along('visitor')).toBeLessThan(along('cdn'));
			expect(along('cdn')).toBeLessThan(along('api'));
			expect(along('api')).toBeLessThan(along('inbox'));

			const again = await layoutPage(page, { direction, spacing: 'normal' });
			expect(placesOf(again)).toEqual(placesOf(page));
		},
	);

	it('leaves room for the title and keeps the page where it started', async () => {
		const input = pageOf(
			[
				{ id: 'frame', shape: 'aws.vpc', text: 'Main network', x: 500, y: 300 },
				{ id: 'one', shape: 'aws.lambda', text: 'One', parentId: 'frame', x: 540, y: 380 },
				{ id: 'two', shape: 'aws.lambda', text: 'Two', parentId: 'frame', x: 540, y: 500 },
			],
			[['one', 'two']],
		);
		const page = await layoutPage(input, { direction: 'right', spacing: 'compact' });
		const frame = page.nodes.frame as ChartNode;
		expect(frame).toMatchObject({ x: 500, y: 300 });
		expect((page.nodes.one as ChartNode).y - frame.y).toBeGreaterThanOrEqual(34);
	});

	it('packs shapes that nothing joins into rows, in the order they had', async () => {
		const nodes = Array.from({ length: 24 }, (_, index) => ({
			id: `node-${index}`,
			shape: 'aws.lambda',
			text: `Function ${index}`,
			x: (index % 3) * 400,
			y: Math.floor(index / 3) * 300,
		}));
		const page = await layoutPage(pageOf(nodes, []), { direction: 'right', spacing: 'normal' });
		expect(faultsIn(page)).toEqual([]);
		const { width, height } = unionRects(Object.values(page.nodes).map(nodeOuterRect)) as Rect;
		expect(width / height).toBeGreaterThan(0.8);
		expect(width / height).toBeLessThan(3.5);
		expect(centreOf(page, 'node-1').x).toBeGreaterThan(centreOf(page, 'node-0').x);
		expect(centreOf(page, 'node-1').y).toBe(centreOf(page, 'node-0').y);
	});

	it('arranges everything around one locked shape', async () => {
		const input = twoRegions();
		const locked = { ...(input.nodes.api as ChartNode), locked: true, x: 900, y: 700 };
		const page = await layoutPage(
			{ ...input, nodes: { ...input.nodes, api: locked } },
			{ direction: 'right', spacing: 'normal' },
		);
		expect(page.nodes.api).toMatchObject({ x: 900, y: 700 });
		expect(faultsIn(page)).toEqual([]);
	});

	it('leaves several locked shapes alone and stays clear of them', async () => {
		const input = pageOf(
			[
				{ id: 'fixed', shape: 'general.rectangle', locked: true, x: 0, y: 0 },
				{ id: 'frame', shape: 'general.container', x: 300, y: 40, width: 400, height: 300 },
				{ id: 'held', shape: 'aws.s3', parentId: 'frame', locked: true, x: 400, y: 100 },
				{ id: 'a', shape: 'aws.lambda', x: 20, y: 20 },
				{ id: 'b', shape: 'aws.sqs', x: 40, y: 10 },
			],
			[['a', 'b']],
		);
		const page = await layoutPage(input, { direction: 'right', spacing: 'normal' });
		for (const id of ['fixed', 'frame', 'held']) expect(page.nodes[id]).toEqual(input.nodes[id]);
		expect(faultsIn(page)).toEqual([]);
		const again = await layoutPage(page, { direction: 'right', spacing: 'normal' });
		expect(placesOf(again)).toEqual(placesOf(page));
	});

	it('keeps the inside of a group and drops hand-set bends', async () => {
		const input = pageOf(
			[
				{ id: 'a', shape: 'general.rectangle', groupId: 'pair', x: 100, y: 100 },
				{ id: 'b', shape: 'general.ellipse', groupId: 'pair', x: 130, y: 220 },
				{ id: 'c', shape: 'general.rectangle', x: -500, y: 900 },
			],
			[
				['a', 'b', { waypoints: [{ x: 90, y: 200 }] }],
				['c', 'a', { waypoints: [{ x: 0, y: 0 }], source: nodeEndpoint('c', 'top', 0.2) }],
			],
		);
		const page = await layoutPage(input, { direction: 'right', spacing: 'normal' });
		const { a, b } = page.nodes as Record<string, ChartNode>;
		expect([(b?.x ?? 0) - (a?.x ?? 0), (b?.y ?? 0) - (a?.y ?? 0)]).toEqual([30, 120]);
		expect(page.edges['line-0']?.waypoints).toEqual([
			{ x: (a?.x ?? 0) - 10, y: (a?.y ?? 0) + 100 },
		]);
		expect(page.edges['line-1']).toMatchObject({
			waypoints: [],
			source: { side: 'right', offset: null },
		});
	});

	it('copes with loops, lines to nothing and lines between a frame and its contents', async () => {
		const input = pageOf(
			[
				{ id: 'frame', shape: 'general.container', text: 'Frame' },
				{ id: 'a', shape: 'general.process', parentId: 'frame' },
				{ id: 'b', shape: 'general.process', parentId: 'frame' },
				{ id: 'c', shape: 'general.process' },
				{ id: 'empty', shape: 'general.container' },
			],
			[
				['a', 'b'],
				['b', 'c'],
				['c', 'a'],
				['a', 'a'],
				['frame', 'a'],
				['c', 'c', { target: { type: 'point', x: 40, y: 700 } }],
			],
		);
		const page = await layoutPage(input, { direction: 'down', spacing: 'roomy' });
		expect(faultsIn(page)).toEqual([]);
		expect(await layoutPage(createPage(), { direction: 'up', spacing: 'normal' })).toMatchObject({
			nodes: {},
		});
	});

	it('leaves a line just enough room for its text', async () => {
		const page = await layoutPage(
			pageOf(
				[
					{ id: 'a', shape: 'aws.lambda', text: 'A' },
					{ id: 'b', shape: 'aws.lambda', text: 'B' },
					{ id: 'c', shape: 'aws.lambda', text: 'C' },
				],
				[
					['a', 'b', { text: 'a rather long text on a line' }],
					['b', 'c'],
				],
			),
			{ direction: 'right', spacing: 'normal' },
		);
		const [a, b, c] = ['a', 'b', 'c'].map((id) => nodeRect(page.nodes[id] as ChartNode)) as [
			Rect,
			Rect,
			Rect,
		];
		const text = edgeTextSize(page.edges['line-0'] as ChartEdge).width;
		const gap = b.x - a.x - a.width;
		expect(gap).toBeGreaterThanOrEqual(text + 24);
		expect(gap).toBeLessThanOrEqual(text + 80);
		expect(c.x - b.x - b.width).toBeLessThan(80);
	});

	it('follows an arrow that is drawn at the start of its line', async () => {
		const page = await layoutPage(
			pageOf(
				[
					{ id: 'cdn', shape: 'aws.cloudfront', text: 'CDN' },
					{ id: 'firewall', shape: 'aws.waf', text: 'Firewall' },
				],
				[['cdn', 'firewall', { startMarker: 'arrow', endMarker: 'none' }]],
			),
			{ direction: 'right', spacing: 'normal' },
		);
		expect(centreOf(page, 'firewall').x).toBeLessThan(centreOf(page, 'cdn').x);
	});

	it('never makes steps in a container that start together look like a sequence', async () => {
		const process = 'general.process';
		const decision = 'general.decision';
		const checks = ['size', 'format', 'virus'].map((id) => ({
			id,
			shape: process,
			text: id,
			parentId: 'checks',
		}));
		const updates = ['index', 'feed', 'alert'].map((id) => ({
			id,
			shape: process,
			text: id,
			parentId: 'updates',
		}));
		const page = pageOf(
			[
				{ id: 'upload', shape: process, text: 'Upload' },
				{ id: 'resize', shape: process, text: 'Resize' },
				{ id: 'checks', shape: 'general.container', text: 'Run at the same time' },
				...checks,
				{ id: 'passed', shape: decision, text: 'Passed?', height: 70 },
				{ id: 'review', shape: decision, text: 'Review?', height: 70 },
				{ id: 'reject', shape: process, text: 'Reject' },
				{ id: 'updates', shape: 'general.container', text: 'Run at the same time' },
				...updates,
				{ id: 'done', shape: process, text: 'Done' },
				{ id: 'log', shape: process, text: 'Log' },
			],
			[
				['upload', 'resize'],
				['resize', 'size'],
				['size', 'passed'],
				['resize', 'format'],
				['format', 'passed'],
				['resize', 'virus'],
				['size', 'review'],
				['passed', 'reject'],
				['passed', 'index'],
				['index', 'done'],
				['passed', 'feed'],
				['feed', 'done'],
				['passed', 'alert'],
				['alert', 'done'],
				['done', 'log'],
			],
		);
		const options = { direction: 'down', spacing: 'normal' } as const;
		const arranged = await layoutPage(page, options);
		for (const steps of [checks, updates]) {
			const heights = steps.map(({ id }) => Math.round(centreOf(arranged, id).y));
			expect(new Set(heights).size, heights.join(', ')).toBe(1);
		}
		expect(placesOf(await layoutPage(arranged, options))).toEqual(placesOf(arranged));
	});

	it('moves shapes out of the order they are listed in when fewer lines cross that way', async () => {
		const sources = ['firewall-1', 'firewall-2', 'zone', 'certificate-1', 'certificate-2'];
		const page = pageOf(
			[
				{ id: 'edge', shape: 'aws.region', text: 'Edge' },
				...sources.map((id) => ({ id, shape: 'aws.waf', text: id, parentId: 'edge' })),
				{ id: 'site-1', shape: 'aws.cloudfront', text: 'Site 1', parentId: 'edge' },
				{ id: 'site-2', shape: 'aws.cloudfront', text: 'Site 2', parentId: 'edge' },
			],
			[
				['zone', 'site-1', { text: 'alias' }],
				['zone', 'site-2', { text: 'alias' }],
				['firewall-1', 'site-1', { text: 'rate limit' }],
				['firewall-2', 'site-2', { text: 'rate limit' }],
				['certificate-1', 'site-1', { text: 'TLS cert' }],
				['certificate-2', 'site-2', { text: 'TLS cert' }],
			],
		);
		const options = { direction: 'right', spacing: 'normal' } as const;
		const tidied = await layoutPage(page, options);
		expect(countFaults(tidied)).toBe(0);
		expect(placesOf(await layoutPage(tidied, options))).toEqual(placesOf(tidied));

		// The same places with other lines are not left as they are, although they are in order.
		const edges = Object.fromEntries(
			Object.values(tidied.edges).map((edge) => {
				const { source } = edge;
				const from = source.type === 'node' ? source.nodeId : '';
				const swapped = from.replace(/[12]$/, (digit) => (digit === '1' ? '2' : '1'));
				const isFirewall = from.startsWith('firewall');
				return [edge.id, isFirewall ? { ...edge, source: { ...source, nodeId: swapped } } : edge];
			}),
		) as Page['edges'];
		const changed = { ...tidied, edges };
		expect(countFaults(changed)).toBeGreaterThan(0);
		expect(countFaults(await layoutPage(changed, options))).toBe(0);
	});

	it('keeps a real diagram clear, and in a shape that can be read on a screen', async () => {
		const path = '../../../../packages/diagram/src/convert/fixtures/current-prod.drawio';
		const { document } = fromDrawio(readFileSync(new URL(path, import.meta.url), 'utf8'));
		const options = { direction: 'right', spacing: 'normal' } as const;
		const page = await layoutPage(document.pages[0] as Page, options);
		const { width, height } = unionRects(Object.values(page.nodes).map(nodeOuterRect)) as Rect;
		expect(faultsIn(page)).toEqual([]);
		expect(countFaults(page)).toBeLessThan(3);
		expect(width / height).toBeLessThan(3.2);
		expect(placesOf(await layoutPage(page, options))).toEqual(placesOf(page));
	});
});
