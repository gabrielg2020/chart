import { describe, expect, it } from 'vitest';
import { ChartEdgeSchema, ChartNodeSchema, type Id } from '../model/schema.ts';
import { copyElements, pasteElements } from './clipboard.ts';
import { groupNodes } from './group.ts';
import { box, edgeIn, frame, line, nodeIn, pageOf, placeOf } from './testing.ts';

const page = groupNodes(
	pageOf(
		[
			frame('vpc', [0, 0, 400, 400]),
			frame('subnet', [50, 50, 200, 200], { parentId: 'vpc' }),
			box('api', [60, 60, 40, 40], { parentId: 'subnet', z: 9 }),
			box('db', [160, 60, 40, 40], { parentId: 'subnet', z: 4 }),
			box('out', [600, 0, 40, 40]),
		],
		[
			line('inner', 'api', 'db', { waypoints: [{ x: 120, y: 20 }] }),
			line('leaving', 'api', 'out'),
			line('loose', [0, 500], [100, 500]),
		],
	),
	['api', 'db'],
);

describe('copyElements', () => {
	it('takes contents and the lines between them as plain data', () => {
		const copy = JSON.parse(JSON.stringify(copyElements(page, ['subnet', 'loose', 'gone'])));
		expect(copy.nodes.map((node: { id: Id }) => node.id)).toEqual(['subnet', 'api', 'db']);
		expect(copy.edges.map((edge: { id: Id }) => edge.id)).toEqual(['inner', 'loose']);
		expect(ChartNodeSchema.array().parse(copy.nodes)).toEqual(copy.nodes);
		expect(ChartEdgeSchema.array().parse(copy.edges)).toEqual(copy.edges);
	});
});

describe('pasteElements', () => {
	it('gives everything a new identity and keeps what belongs together', () => {
		const pasted = pasteElements(page, copyElements(page, ['subnet']), {
			offset: { x: 700, y: 0 },
		});
		expect(pasted.ids).toHaveLength(4);
		expect(pasted.ids.filter((id) => id in page.nodes || id in page.edges)).toEqual([]);

		const nodes = pasted.ids.slice(0, 3).map((id) => nodeIn(pasted.page, id));
		const [subnet, db, api] = nodes;
		expect(subnet?.parentId).toBeNull();
		expect([db?.parentId, api?.parentId]).toEqual([subnet?.id, subnet?.id]);
		expect(db?.groupId).toBe(api?.groupId);
		expect(db?.groupId).not.toBe(nodeIn(page, 'db').groupId);
		expect(placeOf(pasted.page, api?.id as Id)).toEqual([760, 60, 40, 40]);
		expect(edgeIn(pasted.page, pasted.ids[3] as Id)).toMatchObject({
			source: { nodeId: api?.id },
			target: { nodeId: db?.id },
			waypoints: [{ x: 820, y: 20 }],
		});
		expect(Math.min(...nodes.map((node) => node.z))).toBeGreaterThan(9);
		expect(pasted.page.nodes.api).toBe(page.nodes.api);
	});

	it('says which copies stand for the rest: the outermost, and lines that were picked', () => {
		const outermost = (ids: Id[]): string[] => {
			const pasted = pasteElements(page, copyElements(page, ids), { offset: { x: 0, y: 0 } });
			return pasted.outermost.map((id) => {
				const node = pasted.page.nodes[id];
				return node ? `${node.width} wide` : 'line';
			});
		};
		expect(outermost(['vpc'])).toEqual(['400 wide']);
		expect(outermost(['subnet', 'api'])).toEqual(['200 wide']);
		expect(outermost(['api', 'db'])).toEqual(['40 wide', '40 wide']);
		expect(outermost(['api', 'db', 'inner', 'leaving'])).toEqual(['40 wide', '40 wide', 'line']);
	});

	it('centres on a point and lands in the container there', () => {
		const clipboard = copyElements(page, ['api', 'db']);
		const pasted = pasteElements(page, clipboard, { centre: { x: 330, y: 330 } });
		const places = pasted.ids.slice(0, 2).map((id) => nodeIn(pasted.page, id));
		expect(places.map((node) => [node.x, node.y, node.parentId])).toEqual([
			[360, 330, 'vpc'],
			[260, 330, 'vpc'],
		]);
	});

	it('adds nothing to a page without room', () => {
		const clipboard = copyElements(page, ['vpc']);
		const many = Array.from({ length: 1_998 }, (_, index) => box(`n${index}`, [0, 0, 10, 10]));
		const full = pageOf(many);
		expect(pasteElements(full, clipboard, { offset: { x: 0, y: 0 } })).toEqual({
			page: full,
			ids: [],
			outermost: [],
		});
	});
});
