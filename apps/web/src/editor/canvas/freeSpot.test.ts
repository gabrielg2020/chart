import { nodeOuterRect, type Page, rectContainsRect, rectsOverlap } from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { freeSpot } from './freeSpot.ts';
import { box, container, pageOf } from './testPages.ts';

function icon(id: string, x: number, y: number) {
	return box(id, x, y, { shape: 'aws.sqs', width: 64, height: 64, text: `Queue ${id}` });
}

function add(page: Page, id: string): Page {
	const node = icon(id, 400, 300);
	return { ...page, nodes: { ...page.nodes, [id]: { ...node, ...freeSpot(page, node) } } };
}

describe('freeSpot', () => {
	it('leaves a shape where it is when there is room', () => {
		expect(freeSpot(pageOf([]), icon('a', 400, 300))).toEqual({ x: 400, y: 300 });
	});

	it('keeps shapes added one after another apart, labels included, and close together', () => {
		const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
		const areas = Object.values(ids.reduce(add, pageOf([])).nodes).map(nodeOuterRect);
		areas.forEach((area, index) => {
			for (const other of areas.slice(index + 1)) expect(rectsOverlap(area, other)).toBe(false);
			expect(Math.hypot(area.x - 400, area.y - 300)).toBeLessThan(260);
		});
	});

	it('fits inside a container, clear of its border and title', () => {
		const vpc = container('vpc', 380, 290, { text: 'A title', width: 300, height: 300 });
		const spot = freeSpot(pageOf([vpc]), icon('a', 400, 300));
		const area = nodeOuterRect({ ...icon('a', 0, 0), ...spot });
		expect(rectContainsRect(nodeOuterRect(vpc), area)).toBe(true);
		expect(spot.y).toBeGreaterThan(300);
	});

	it('goes outside a container without room', () => {
		const small = container('small', 390, 290, { width: 100, height: 90 });
		const spot = freeSpot(pageOf([small]), icon('a', 400, 300));
		const area = nodeOuterRect({ ...icon('a', 0, 0), ...spot });
		expect(rectsOverlap(nodeOuterRect(small), area)).toBe(false);
	});
});
