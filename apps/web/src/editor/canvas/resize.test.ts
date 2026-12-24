import { describe, expect, it } from 'vitest';
import { resizeHandleAt } from './handles.ts';
import { keepAround, resizeAroundContents, resizeRect, snapResize, snapTargets } from './resize.ts';
import { box, container, pageOf } from './testPages.ts';

const from = { x: 100, y: 100, width: 200, height: 100 };
const minimum = { width: 20, height: 20 };

describe('resizeRect', () => {
	it('keeps the opposite corner still', () => {
		const rect = resizeRect(from, 'nw', { x: -50, y: 20 }, { keepProportions: false, minimum });
		expect(rect).toEqual({ x: 50, y: 120, width: 250, height: 80 });
	});

	it('stops at the smallest size instead of turning inside out', () => {
		const rect = resizeRect(from, 'w', { x: 900, y: 0 }, { keepProportions: false, minimum });
		expect(rect).toEqual({ x: 280, y: 100, width: 20, height: 100 });
	});

	it('keeps proportions, growing evenly to both sides of a dragged edge', () => {
		const rect = resizeRect(from, 'e', { x: 100, y: 0 }, { keepProportions: true, minimum });
		expect(rect).toEqual({ x: 100, y: 75, width: 300, height: 150 });
	});

	it('keeps proportions at the smallest size too', () => {
		const rect = resizeRect(from, 'se', { x: -500, y: -500 }, { keepProportions: true, minimum });
		expect(rect.width / rect.height).toBe(2);
		expect(rect.height).toBe(20);
	});
});

describe('snapResize', () => {
	const page = pageOf([box('other', 347, 400)]);
	const targets = snapTargets(page, new Set(), { x: 0, y: 0, width: 1000, height: 1000 });
	const options = { grid: 10, tolerance: 6, keepProportions: false };

	it('lines the moving side up with another shape and says where', () => {
		const { delta, guides } = snapResize(from, 'e', { x: 44, y: 3 }, targets, options);
		expect(delta.x).toBe(47);
		expect(guides).toEqual([{ axis: 'x', at: 347, from: 100, to: 460 }]);
	});

	it('falls back to the grid', () => {
		const { delta, guides } = snapResize(from, 'se', { x: 13, y: 16 }, targets, options);
		expect(delta).toEqual({ x: 10, y: 20 });
		expect(guides).toEqual([]);
	});
});

describe('containers', () => {
	it('stop at their contents', () => {
		const page = pageOf([container('c', 0, 0), box('a', 200, 150, { parentId: 'c' })]);
		const before = { x: 0, y: 0, width: 400, height: 300 };
		const after = { x: 0, y: 0, width: 100, height: 80 };
		const { c, a } = resizeAroundContents(page, new Set(['c']), before, after).nodes;
		expect(c?.width).toBeGreaterThanOrEqual(300);
		expect(c?.height).toBeGreaterThanOrEqual(210);
		expect(a).toMatchObject({ x: 200, y: 150, width: 100 });
	});

	it('do not jump when the contents already stuck out', () => {
		const contents = { x: 50, y: 50, width: 500, height: 50 };
		expect(keepAround(from, { ...from, width: 150 }, contents)).toMatchObject({ width: 200 });
	});
});

describe('resizeHandleAt', () => {
	it('leaves the middle of a small shape free to drag it by', () => {
		const small = { x: 0, y: 0, width: 40, height: 20 };
		expect(resizeHandleAt(small, { x: 20, y: 10 }, 1, 25)).toBeNull();
		expect(resizeHandleAt(small, { x: 48, y: 28 }, 1, 25)).toBe('se');
	});
});
