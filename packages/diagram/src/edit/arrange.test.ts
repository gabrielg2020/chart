import { describe, expect, it } from 'vitest';
import type { Id, Page } from '../model/schema.ts';
import { paintOrder } from '../render/paintOrder.ts';
import { alignNodes, distributeNodes } from './arrange.ts';
import { groupNodes, setLocked, ungroupNodes, withGroups } from './group.ts';
import { reorderElements } from './order.ts';
import { box, edgeIn, frame, line, nodeIn, pageOf, placeOf } from './testing.ts';

describe('alignNodes', () => {
	const page = pageOf(
		[
			frame('vpc', [100, 0, 200, 200]),
			box('api', [150, 50, 20, 20], { parentId: 'vpc' }),
			box('db', [150, 90, 20, 20], { parentId: 'vpc' }),
			box('a', [40, 300, 50, 50]),
			box('pinned', [0, 0, 10, 10], { locked: true }),
		],
		[line('l', 'api', 'db', { waypoints: [{ x: 160, y: 80 }] })],
	);

	it.each([
		['left', 40, 40],
		['centre', 70, 145],
		['right', 100, 250],
	] as const)('lines up to the %s, taking contents along', (to, vpc, a) => {
		const next = alignNodes(page, ['vpc', 'api', 'a', 'pinned'], to);
		expect(placeOf(next, 'vpc')).toEqual([vpc, 0, 200, 200]);
		expect(placeOf(next, 'a')).toEqual([a, 300, 50, 50]);
		expect(placeOf(next, 'api')).toEqual([vpc + 50, 50, 20, 20]);
		expect(edgeIn(next, 'l').waypoints).toEqual([{ x: vpc + 60, y: 80 }]);
		expect(next.nodes.pinned).toBe(page.nodes.pinned);
		expect(alignNodes(next, ['vpc', 'api', 'a'], to)).toBe(next);
	});

	it('moves a group as one, and lines up its members when it is all there is', () => {
		const grouped = groupNodes(
			pageOf([box('a', [0, 0, 10, 10]), box('b', [50, 50, 10, 10]), box('c', [30, 200, 10, 10])]),
			['a', 'b'],
		);
		const next = alignNodes(grouped, ['a', 'b', 'c'], 'right');
		expect([placeOf(next, 'a')[0], placeOf(next, 'b')[0], placeOf(next, 'c')[0]]).toEqual([
			0, 50, 50,
		]);
		expect(placeOf(alignNodes(grouped, ['a', 'b'], 'top'), 'b')[1]).toBe(0);
	});
});

describe('distributeNodes', () => {
	it('gives equal gaps between shapes of different sizes', () => {
		const page = pageOf([
			box('c', [300, 0, 60, 10]),
			box('a', [0, 0, 100, 10]),
			box('b', [110, 0, 20, 10]),
		]);
		const next = distributeNodes(page, ['a', 'b', 'c'], 'horizontal');
		expect(placeOf(next, 'b')).toEqual([190, 0, 20, 10]);
		expect(next.nodes.a).toBe(page.nodes.a);
		expect(next.nodes.c).toBe(page.nodes.c);
		expect(distributeNodes(next, ['a', 'b', 'c'], 'horizontal')).toBe(next);
		expect(distributeNodes(page, ['a', 'b'], 'horizontal')).toBe(page);
	});
});

describe('reorderElements', () => {
	const page = pageOf(
		[
			frame('vpc', [0, 0, 500, 500], { z: 3 }),
			frame('other', [0, 0, 500, 500], { z: 4 }),
			box('a', [0, 0, 100, 100], { z: 1 }),
			box('far', [900, 900, 100, 100], { z: 2 }),
			box('b', [50, 50, 100, 100], { z: 3 }),
			box('c', [60, 60, 100, 100], { z: 4 }),
		],
		[line('l', 'a', 'b', { z: 0 }), line('m', 'a', 'b', { z: 0 })],
	);
	const order = (from: Page, ids: Id[]): string => {
		const { containers, edges, nodes } = paintOrder(from);
		const drawn = [...containers, ...edges, ...nodes].map((element) => element.id);
		return drawn.filter((id) => ids.includes(id)).join(' ');
	};
	const shapes = ['a', 'b', 'c', 'far'];

	it.each([
		['front', ['a'], 'far b c a'],
		['back', ['c', 'b'], 'b c a far'],
		['forward', ['a'], 'far b a c'],
		['forward', ['a', 'b'], 'far c a b'],
		['backward', ['c'], 'a far c b'],
		['forward', ['far'], 'a far b c'],
	] as const)('%s with %j gives %s', (to, ids, expected) => {
		const next = reorderElements(page, ids, to);
		expect(order(next, shapes)).toBe(expected);
		expect(next.nodes.vpc).toBe(page.nodes.vpc);
		expect(next.edges).toBe(page.edges);
	});

	it('returns the page when nothing overlaps or it is on top already', () => {
		expect(reorderElements(page, ['far'], 'forward')).toBe(page);
		expect(reorderElements(page, ['c'], 'front')).toBe(page);
		expect(reorderElements(setLocked(page, ['a'], true), ['a'], 'front').nodes.b).toBe(
			page.nodes.b,
		);
	});

	it('works for lines and containers that share a level', () => {
		expect(order(reorderElements(page, ['l'], 'forward'), ['l', 'm'])).toBe('m l');
		expect(order(reorderElements(page, ['other'], 'back'), ['vpc', 'other'])).toBe('other vpc');
	});

	it('still finds room after many steps between the same two shapes', () => {
		let next = page;
		for (let step = 0; step < 200; step++) {
			next = reorderElements(next, ['a'], 'forward');
			next = reorderElements(next, ['b'], 'forward');
			next = reorderElements(next, ['a', 'b'], 'backward');
		}
		expect(new Set(shapes.map((id) => nodeIn(next, id).z)).size).toBe(4);
	});
});

describe('groups', () => {
	const page = pageOf([
		box('a', [0, 0, 10, 10]),
		box('b', [0, 0, 10, 10]),
		box('c', [0, 0, 10, 10]),
	]);

	it('merges a group into a larger one and breaks it up again', () => {
		const pair = groupNodes(page, ['a', 'b']);
		expect([...withGroups(pair, ['a', 'gone'])]).toEqual(['a', 'b']);
		const three = groupNodes(pair, ['b', 'c']);
		expect(new Set(['a', 'b', 'c'].map((id) => nodeIn(three, id).groupId)).size).toBe(1);
		expect(groupNodes(three, ['a', 'c'])).toBe(three);
		expect(ungroupNodes(three, ['a'])).toEqual(page);
	});

	it('needs two shapes', () => {
		expect(groupNodes(page, ['a', 'a', 'gone'])).toBe(page);
	});
});
