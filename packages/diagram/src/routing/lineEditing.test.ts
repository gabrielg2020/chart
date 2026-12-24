import { describe, expect, it } from 'vitest';
import type { ChartEdge, Point } from '../model/schema.ts';
import { anchorNear, nodeAnchor } from './anchors.ts';
import { closestPointOnRoute } from './path.ts';
import { routePage } from './routePage.ts';
import { box, isRightAngled, line, pageOf, randomPage, routeOf, seededRandom } from './testing.ts';
import { moveSegment } from './waypoints.ts';

describe('moveSegment', () => {
	const nodes = [box('a', 0, 0), box('b', 400, 300)];
	const edge = line('ab', 'a', 'b', {
		source: { type: 'node', nodeId: 'a', side: 'right', offset: null },
		target: { type: 'node', nodeId: 'b', side: 'left', offset: null },
	});
	const route = routeOf(routePage(pageOf(nodes, [edge])), 'ab');

	it('moves the run and leaves the rest of the line alone', () => {
		const moved = moveSegment(edge, route, 1, { x: 60, y: 25 });
		const { points } = routeOf(routePage(pageOf(nodes, [moved])), 'ab');
		const [start, corner, , end] = route.points as [Point, Point, Point, Point];
		expect(points).toEqual([
			start,
			{ x: corner.x + 60, y: start.y },
			{ x: corner.x + 60, y: end.y },
			end,
		]);
	});

	it('stops a run before it gets behind the shape', () => {
		const moved = moveSegment(edge, route, 1, { x: -500, y: 0 });
		const { points } = routeOf(routePage(pageOf(nodes, [moved])), 'ab');
		expect(points).toHaveLength(4);
		expect(points[1]?.x).toBeGreaterThan(130);
		expect(points[1]?.x).toBeLessThan(145);
	});

	it('gives the first run a step when it is dragged off its shape', () => {
		const moved = moveSegment(edge, route, 0, { x: 0, y: -80 });
		const { points } = routeOf(routePage(pageOf(nodes, [moved])), 'ab');
		expect(points[0]).toEqual(route.points[0]);
		expect(isRightAngled(points)).toBe(true);
		expect(points.some(({ y }) => y === -50)).toBe(true);
	});

	it('returns the same edge when nothing moves', () => {
		expect(moveSegment(edge, route, 1, { x: 0, y: 40 })).toBe(edge);
		expect(moveSegment(edge, route, 9, { x: 10, y: 0 })).toBe(edge);
		const straight = { ...edge, routing: 'straight' as const };
		expect(moveSegment(straight, route, 1, { x: 60, y: 0 })).toBe(straight);
	});

	it('never jumps to other sides on made-up pages', () => {
		for (const seed of [1, 2, 3, 4, 5, 6]) {
			const page = randomPage(seed, 'jitter');
			const random = seededRandom(seed);
			for (const [id, before] of routePage(page)) {
				const segment = Math.floor(random() * (before.points.length - 1));
				const by = Math.round(random() * 120) - 60;
				const moved = moveSegment(page.edges[id] as ChartEdge, before, segment, { x: by, y: by });
				if (moved === page.edges[id]) continue;
				const after = routeOf(routePage({ ...page, edges: { [id]: moved } }), id);
				expect(isRightAngled(after.points), id).toBe(true);
				expect(after.sourceSide, id).toBe(before.sourceSide);
				expect(after.targetSide, id).toBe(before.targetSide);
			}
		}
	});
});

describe('closestPointOnRoute', () => {
	it('finds the place on a right-angled line', () => {
		const nodes = [box('a', 0, 0), box('b', 400, 0)];
		const route = routeOf(routePage(pageOf(nodes, [line('ab', 'a', 'b')])), 'ab');
		expect(closestPointOnRoute(route, { x: 190, y: 50 })).toEqual({
			point: { x: 190, y: 30 },
			distance: 20,
			position: 0.25,
			segment: 0,
		});
		expect(closestPointOnRoute(route, { x: 0, y: 30 }).position).toBe(0);
		expect(closestPointOnRoute(route, { x: 900, y: 30 }).position).toBe(1);
	});

	it('follows the drawn curve, and names the step between two waypoints', () => {
		const waypoints = [
			{ x: 200, y: 200 },
			{ x: 400, y: -100 },
		];
		const nodes = [box('a', 0, 0), box('b', 600, 0)];
		const edge = line('ab', 'a', 'b', { routing: 'curved', waypoints });
		const route = routeOf(routePage(pageOf(nodes, [edge])), 'ab');
		const middle = closestPointOnRoute(route, { x: 300, y: 50 });
		expect(middle.segment).toBe(1);
		expect(middle.distance).toBeLessThan(5);
		expect(middle.position).toBeCloseTo(0.5, 1);
		expect(closestPointOnRoute(route, { x: 200, y: 200 }).distance).toBeLessThan(0.5);
		expect(closestPointOnRoute(route, { x: 560, y: -20 }).segment).toBe(2);
	});
});

describe('anchorNear', () => {
	it('gives back the anchor that a point came from', () => {
		for (const shape of ['general.rectangle', 'general.ellipse', 'aws.lambda']) {
			const node = box('a', 40, 20, { shape, width: 100, height: 100, text: 'Name' });
			for (const side of ['top', 'right', 'bottom', 'left'] as const) {
				const near = anchorNear(node, nodeAnchor(node, side, 0.45));
				expect(near.side, `${shape} ${side}`).toBe(side);
				expect(near.offset, `${shape} ${side}`).toBeCloseTo(0.45, 5);
			}
		}
	});

	it('stays on the side when the point is past its end', () => {
		expect(anchorNear(box('a', 0, 0), { x: 60, y: -500 })).toEqual({ side: 'top', offset: 0.5 });
		const { offset } = anchorNear(box('a', 0, 0), { x: 500, y: 500 });
		expect(offset).toBe(1);
	});
});
