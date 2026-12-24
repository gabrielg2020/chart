import { type Point, routePage } from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { elementsInRect, type Hit, hitTest } from './hitTest.ts';
import { box, container, line, pageOf } from './testPages.ts';

const page = pageOf(
	[
		container('outer', 0, 0),
		box('a', 40, 100, { parentId: 'outer' }),
		box('b', 260, 100, { parentId: 'outer' }),
		box('under', 600, 0),
		box('over', 650, 20),
	],
	[line('ab', 'a', 'b')],
);
const routes = routePage(page);

function hitAt(point: Point, tolerance = 5): Hit | null {
	return hitTest(page, routes, point, { tolerance });
}

describe('hitTest', () => {
	it('takes the shape in front where two overlap', () => {
		expect(hitAt({ x: 670, y: 40 })).toEqual({ type: 'node', id: 'over' });
		expect(hitAt({ x: 610, y: 10 })).toEqual({ type: 'node', id: 'under' });
	});

	it('takes a thin line from a few pixels away, but not from further', () => {
		expect(hitAt({ x: 200, y: 134 })).toMatchObject({ type: 'edge', id: 'ab', part: 'line' });
		expect(hitAt({ x: 200, y: 142 })).toMatchObject({ type: 'container', part: 'inside' });
		expect(hitAt({ x: 200, y: 142 }, 14)).toMatchObject({ type: 'edge', id: 'ab' });
	});

	it('tells the border of a container from its inside', () => {
		expect(hitAt({ x: 2, y: 200 })).toEqual({ type: 'container', id: 'outer', part: 'frame' });
		expect(hitAt({ x: 200, y: 250 })).toEqual({ type: 'container', id: 'outer', part: 'inside' });
	});

	it('takes the text of a line before a shape beneath it', () => {
		const labelled = pageOf(
			[box('a', 0, 0), box('b', 300, 0), box('back', 150, 0)],
			[line('ab', 'a', 'b', { text: 'calls', routing: 'straight' })],
		);
		const labelledRoutes = routePage(labelled);
		const at = labelledRoutes.get('ab')?.labelPoint as Point;
		expect(hitTest(labelled, labelledRoutes, at, { tolerance: 5 })).toMatchObject({
			id: 'ab',
			part: 'text',
		});
	});

	it('gives a finger room around small shapes, before the lines that meet them', () => {
		const at = { x: 144, y: 131 };
		expect(hitAt(at)).toMatchObject({ type: 'edge', id: 'ab' });
		const finger = (smallestTarget: number): Hit | null =>
			hitTest(page, routes, at, { tolerance: 5, smallestTarget });
		expect(finger(120)).toEqual({ type: 'node', id: 'a' });
		expect(finger(40)).toMatchObject({ type: 'edge', id: 'ab' });
	});

	it('finds nothing on empty canvas', () => {
		expect(hitAt({ x: 500, y: 500 })).toBeNull();
	});
});

describe('elementsInRect', () => {
	it('picks up what it touches, but containers only when they are inside', () => {
		expect(elementsInRect(page, routes, { x: 20, y: 90, width: 60, height: 40 })).toEqual(['a']);
		const everything = { x: -10, y: -10, width: 1000, height: 500 };
		expect(elementsInRect(page, routes, everything)).toHaveLength(6);
	});

	it('picks up a line that only passes through', () => {
		const between = { x: 190, y: 110, width: 10, height: 40 };
		expect(elementsInRect(page, routes, between)).toEqual(['ab']);
	});

	it('leaves locked shapes alone', () => {
		const locked = pageOf([box('a', 0, 0, { locked: true }), box('b', 200, 0)]);
		const all = { x: -10, y: -10, width: 500, height: 500 };
		expect(elementsInRect(locked, new Map(), all)).toEqual(['b']);
	});
});
