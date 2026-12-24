import { describe, expect, it } from 'vitest';
import { moveElements, resizeNodes } from './move.ts';
import { box, edgeIn, frame, line, pageOf, placeOf } from './testing.ts';

const bend = { waypoints: [{ x: 50, y: 50 }] };

describe('moveElements', () => {
	it('moves the contents of a container once, even when they are selected too', () => {
		const page = pageOf([
			frame('vpc', [0, 0, 400, 400]),
			frame('subnet', [20, 20, 200, 200], { parentId: 'vpc' }),
			box('api', [40, 40, 50, 50], { parentId: 'subnet', locked: true }),
			box('other', [500, 0, 50, 50]),
		]);
		const next = moveElements(page, ['vpc', 'api', 'subnet', 'gone'], { x: 10, y: -5 });
		expect(placeOf(next, 'vpc')).toEqual([10, -5, 400, 400]);
		expect(placeOf(next, 'subnet')).toEqual([30, 15, 200, 200]);
		expect(placeOf(next, 'api')).toEqual([50, 35, 50, 50]);
		expect(next.nodes.other).toBe(page.nodes.other);
		expect(next.edges).toBe(page.edges);
	});

	it('leaves a locked container but moves what is selected inside it', () => {
		const page = pageOf([
			frame('vpc', [0, 0, 400, 400], { locked: true }),
			box('api', [40, 40, 50, 50], { parentId: 'vpc' }),
			box('db', [140, 40, 50, 50], { parentId: 'vpc' }),
		]);
		const next = moveElements(page, ['vpc', 'api'], { x: 10, y: 0 });
		expect(next.nodes.vpc).toBe(page.nodes.vpc);
		expect(next.nodes.db).toBe(page.nodes.db);
		expect(placeOf(next, 'api')).toEqual([50, 40, 50, 50]);
		expect(moveElements(page, ['vpc'], { x: 10, y: 0 })).toBe(page);
	});

	it('moves bends when both ends move, and not when one does', () => {
		const page = pageOf(
			[box('a', [0, 0, 10, 10]), box('b', [100, 0, 10, 10]), box('c', [200, 0, 10, 10])],
			[line('ab', 'a', 'b', bend), line('bc', 'b', 'c', bend)],
		);
		const next = moveElements(page, ['a', 'b'], { x: 5, y: 5 });
		expect(edgeIn(next, 'ab').waypoints).toEqual([{ x: 55, y: 55 }]);
		expect(next.edges.bc).toBe(page.edges.bc);
	});

	it('moves the free ends and bends of a selected line only', () => {
		const page = pageOf(
			[box('a', [0, 0, 10, 10])],
			[
				line('chosen', 'a', [100, 100], bend),
				line('ignored', [0, 0], [100, 100], bend),
				line('locked', [0, 0], [100, 100], { ...bend, locked: true }),
			],
		);
		const next = moveElements(page, ['chosen', 'locked'], { x: 5, y: 5 });
		expect(edgeIn(next, 'chosen')).toMatchObject({
			source: { type: 'node', nodeId: 'a' },
			target: { type: 'point', x: 105, y: 105 },
			waypoints: [{ x: 55, y: 55 }],
		});
		expect(next.edges.ignored).toBe(page.edges.ignored);
		expect(next.edges.locked).toBe(page.edges.locked);
		expect(next.nodes).toBe(page.nodes);
	});

	it('stops at the end of the page without squashing the selection', () => {
		const page = pageOf([box('a', [999_950, 0, 10, 10]), box('b', [999_900, 0, 10, 10])]);
		const next = moveElements(page, ['a', 'b'], { x: 500, y: 0 });
		expect(placeOf(next, 'a')[0]).toBe(1_000_000);
		expect(placeOf(next, 'b')[0]).toBe(999_950);
	});
});

describe('resizeNodes', () => {
	const page = pageOf(
		[
			frame('vpc', [0, 0, 200, 100]),
			box('api', [20, 40, 40, 40], { parentId: 'vpc' }),
			box('db', [200, 100, 100, 100]),
		],
		[line('l', 'vpc', 'db', { waypoints: [{ x: 150, y: 100 }] })],
	);
	const from = { x: 0, y: 0, width: 300, height: 200 };

	it('scales places, sizes and the bends between, and leaves contents alone', () => {
		const next = resizeNodes(page, ['vpc', 'db'], from, { x: 0, y: 0, width: 600, height: 100 });
		expect(placeOf(next, 'vpc')).toEqual([0, 0, 400, 50]);
		expect(placeOf(next, 'db')).toEqual([400, 50, 200, 50]);
		expect(edgeIn(next, 'l').waypoints).toEqual([{ x: 300, y: 50 }]);
		expect(next.nodes.api).toBe(page.nodes.api);
	});

	const single = { x: 200, y: 100, width: 100, height: 100 };

	it('stops at the smallest size when a side is dragged past the other', () => {
		const rightPastLeft = resizeNodes(page, ['db'], single, { ...single, width: -50 });
		expect(placeOf(rightPastLeft, 'db')).toEqual([200, 100, 8, 100]);
		const leftPastRight = resizeNodes(page, ['db'], single, { ...single, x: 340, width: -40 });
		expect(placeOf(leftPastRight, 'db')).toEqual([292, 100, 8, 100]);
	});

	it('keeps small shapes inside the new box', () => {
		const next = resizeNodes(page, ['vpc', 'db'], from, { x: 0, y: 0, width: 15, height: 200 });
		expect(placeOf(next, 'vpc')).toEqual([0, 0, 10, 100]);
		expect(placeOf(next, 'db')).toEqual([7, 100, 8, 100]);
	});

	it('survives a box without size, and does nothing without a change', () => {
		const flat = { x: 200, y: 100, width: 0, height: 0 };
		const next = resizeNodes(page, ['db'], flat, { x: 0, y: 0, width: 50, height: 50 });
		expect(placeOf(next, 'db').every(Number.isFinite)).toBe(true);
		expect(resizeNodes(page, ['db'], single, single)).toBe(page);
	});
});
