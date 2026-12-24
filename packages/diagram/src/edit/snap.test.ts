import { describe, expect, it } from 'vitest';
import { snapMove } from './snap.ts';
import { box, frame, line, pageOf } from './testing.ts';

const settings = { grid: 10, tolerance: 6 };

describe('snapMove', () => {
	it('lines up an edge with a nearby shape and draws a guide across both', () => {
		const page = pageOf([box('still', [103, 0, 80, 50]), box('a', [0, 200, 40, 40])]);
		const snapped = snapMove(page, new Set(['a']), { x: 99, y: 0 }, settings);
		expect(snapped).toEqual({
			delta: { x: 103, y: 0 },
			guides: [{ axis: 'x', at: 103, from: 0, to: 240 }],
		});
	});

	it('draws one guide through the middle for shapes of one size', () => {
		const page = pageOf([box('still', [103, 0, 40, 40]), box('a', [0, 200, 40, 40])]);
		const { guides } = snapMove(page, new Set(['a']), { x: 105, y: 0 }, settings);
		expect(guides).toEqual([{ axis: 'x', at: 123, from: 0, to: 240 }]);
	});

	it('uses the grid when nothing is near, and leaves the move alone without one', () => {
		const page = pageOf([box('far', [103, 5000, 80, 50]), box('a', [3, 200, 40, 40])]);
		const move = { x: 99, y: 14 };
		expect(snapMove(page, new Set(['a']), move, settings)).toEqual({
			delta: { x: 97, y: 10 },
			guides: [],
		});
		expect(snapMove(page, new Set(['a']), move, { grid: null, tolerance: 6 }).delta).toEqual(move);
	});

	it('lines up with the middle of the container around it, not with its edges', () => {
		const page = pageOf([
			frame('vpc', [0, 0, 405, 305]),
			box('a', [300, 200, 40, 40], { parentId: 'vpc' }),
		]);
		const middle = snapMove(page, new Set(['a']), { x: -120, y: -70 }, settings);
		expect(middle.delta).toEqual({ x: -117.5, y: -67.5 });
		expect(middle.guides).toHaveLength(2);
		const edge = snapMove(page, new Set(['a']), { x: -297, y: -40 }, settings);
		expect(edge).toEqual({ delta: { x: -300, y: -40 }, guides: [] });
	});

	it('matches the gap between two neighbours, before, between and after them', () => {
		const row = [box('b', [203, 0, 50, 40]), box('c', [306, 0, 61, 40])];
		const place = (x: number, left: number) => {
			const page = pageOf([...row, box('a', [left, 300, 44, 34])]);
			const { delta, guides } = snapMove(page, new Set(['a']), { x: x - left, y: -297 }, settings);
			return [left + delta.x, guides.filter((guide) => guide.axis === 'y').length > 0];
		};
		expect(place(108, 0)).toEqual([106, true]);
		expect(place(422, 0)).toEqual([420, true]);

		const wide = pageOf([
			box('b', [0, 0, 50, 40]),
			box('c', [301, 0, 50, 40]),
			box('a', [150, 300, 60, 34]),
		]);
		const between = snapMove(wide, new Set(['a']), { x: -2, y: -297 }, settings);
		expect(150 + between.delta.x).toBe(145.5);
	});

	it('does not line up a container with its own contents', () => {
		const page = pageOf([
			frame('vpc', [0, 0, 400, 400]),
			box('api', [51, 51, 40, 40], { parentId: 'vpc' }),
		]);
		const { delta, guides } = snapMove(page, new Set(['vpc']), { x: 52, y: 52 }, settings);
		expect({ delta, guides }).toEqual({ delta: { x: 50, y: 50 }, guides: [] });
	});

	it('lines up a free line, and holds still along an axis that is not moving', () => {
		const page = pageOf([box('still', [103, 0, 80, 50])], [line('l', [0, 77], [40, 90])]);
		const { delta } = snapMove(page, new Set(['l']), { x: 100, y: 0 }, settings);
		expect(delta).toEqual({ x: 103, y: 0 });
	});

	it('keeps up with a pointer on a page of 500 shapes', () => {
		const nodes = Array.from({ length: 500 }, (_, index) =>
			box(`n${index}`, [(index % 25) * 130, Math.floor(index / 25) * 110, 80, 60]),
		);
		const page = pageOf(nodes);
		const ids = new Set(['n0', 'n1', 'n2']);
		const started = performance.now();
		for (let step = 1; step <= 100; step++) snapMove(page, ids, { x: step * 7, y: step * 3 });
		expect((performance.now() - started) / 100).toBeLessThan(4);
	});
});
