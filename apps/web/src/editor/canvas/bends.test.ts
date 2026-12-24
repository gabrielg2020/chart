import { type EdgeRoute, moveSegment, nodeEndpoint, type Page, routePage } from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { runGrips, withoutBendAt } from './bends.ts';
import { box, line, pageOf } from './testPages.ts';

function routeOf(page: Page): EdgeRoute {
	const route = routePage(page).get('ab');
	if (!route) throw new Error('The line has no route');
	return route;
}

describe('withoutBendAt', () => {
	it('takes a bend off a straight line', () => {
		const edge = line('ab', 'a', 'b', { routing: 'straight', waypoints: [{ x: 150, y: 90 }] });
		const route = routeOf(pageOf([box('a', 0, 0), box('b', 300, 0)], [edge]));
		expect(withoutBendAt(edge, route, { x: 152, y: 88 }, 8)?.waypoints).toEqual([]);
		expect(withoutBendAt(edge, route, { x: 200, y: 88 }, 8)).toBeNull();
	});

	it('lets go of a moved run from either of its corners', () => {
		const before = line('ab', 'a', 'b', {
			source: nodeEndpoint('a', 'right'),
			target: nodeEndpoint('b', 'left'),
		});
		const page = pageOf([box('a', 0, 0), box('b', 300, 300)], [before]);
		const first = routeOf(page);
		const upright = first.points.findIndex((point, index) => {
			const next = first.points[index + 1];
			return index > 0 && next?.x === point.x && next.y !== point.y;
		});
		const edge = moveSegment(before, first, upright, { x: -30, y: 0 });
		expect(edge.waypoints).toHaveLength(1);
		const route = routeOf({ ...page, edges: { ab: edge } });
		const corners = route.points.filter((point) => point.x === edge.waypoints[0]?.x);
		expect(corners).toHaveLength(2);
		for (const corner of corners) {
			expect(withoutBendAt(edge, route, corner, 8)?.waypoints).toEqual([]);
		}
	});

	it('leaves a corner that nobody made', () => {
		const edge = line('ab', 'a', 'b');
		const route = routeOf(pageOf([box('a', 0, 0), box('b', 300, 300)], [edge]));
		expect(withoutBendAt(edge, route, route.points[1] ?? { x: 0, y: 0 }, 8)).toBeNull();
	});
});

describe('runGrips', () => {
	it('keeps clear of the text on the line, and goes when there is no room', () => {
		const edge = line('ab', 'a', 'b', { text: 'calls' });
		const route = routeOf(pageOf([box('a', 0, 0), box('b', 300, 0)], [edge]));
		const [grip] = runGrips(edge, route, 1);
		expect(Math.abs((grip?.at.x ?? 0) - route.labelPoint.x)).toBeGreaterThan(20);
		expect(runGrips(edge, route, 0.15)).toEqual([]);
	});
});
