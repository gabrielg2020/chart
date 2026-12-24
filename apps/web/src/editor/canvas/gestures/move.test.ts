import { describe, expect, it } from 'vitest';
import { box, pageOf } from '../testPages.ts';
import { settleDrag } from './move.ts';

const page = pageOf([box('a', 0, 0), box('b', 303, 200)]);
const ids = new Set(['a']);
const plain = { straight: false, free: false, zoom: 1 };

describe('settleDrag', () => {
	it('lines up with a shape nearby rather than the grid', () => {
		const { delta, guides } = settleDrag(page, ids, { x: 300, y: 0 }, plain);
		expect(delta.x).toBe(303);
		expect(guides.some((guide) => guide.axis === 'x')).toBe(true);
	});

	it('moves freely when snapping is off', () => {
		const wanted = { x: 301.4, y: 7.2 };
		expect(settleDrag(page, ids, wanted, { ...plain, free: true })).toEqual({
			delta: wanted,
			guides: [],
		});
	});

	it('keeps to the longer axis, even when a guide would pull it off', () => {
		const { delta, guides } = settleDrag(
			page,
			ids,
			{ x: 40, y: 198 },
			{ ...plain, straight: true },
		);
		expect(delta).toEqual({ x: 0, y: 200 });
		expect(guides.every((guide) => guide.axis === 'y')).toBe(true);
	});

	it('reaches less far when zoomed in, as it does on screen', () => {
		const { delta } = settleDrag(page, ids, { x: 299, y: 0 }, { ...plain, zoom: 4 });
		expect(delta.x).toBe(300);
	});
});
