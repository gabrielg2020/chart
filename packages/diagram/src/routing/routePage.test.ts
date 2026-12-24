import { getShape } from '@chart/catalogue';
import { describe, expect, it } from 'vitest';
import { nodeEndpoint } from '../model/create.ts';
import type { ChartEdge, ChartNode, Page, Point, Side } from '../model/schema.ts';
import { nodeAnchor } from './anchors.ts';
import type { Box } from './box.ts';
import { traceCubics } from './path.ts';
import { routePage } from './routePage.ts';
import { solidOf } from './solids.ts';
import {
	box,
	crossesBox,
	isRightAngled,
	type Layout,
	line,
	moveNode,
	obstaclesFor,
	pageOf,
	randomPage,
	routeOf,
	seededRandom,
} from './testing.ts';
import type { RouteMap } from './types.ts';

const layouts: readonly Layout[] = ['grid', 'jitter', 'random', 'cluster'];
const madeUp = layouts.flatMap((layout) =>
	[1, 2, 3, 4].map((seed) => ({ layout, seed, page: randomPage(seed, layout) })),
);

function nodeAt(page: Page, end: ChartEdge['source']): ChartNode {
	return page.nodes[end.type === 'node' ? end.nodeId : ''] as ChartNode;
}

/** Every direction that a line can leave a shape in without meeting another one straight away. */
function waysOut(node: ChartNode, obstacles: readonly Box[]): Point[] {
	const { rect, outer } = solidOf(node);
	const steps: Record<Side, Point> = {
		top: { x: 0, y: rect.top - 14 },
		bottom: { x: 0, y: outer.bottom + 18 },
		left: { x: rect.left - 14, y: 0 },
		right: { x: rect.right + 14, y: 0 },
	};
	return (Object.keys(steps) as Side[]).flatMap((side) => {
		const anchor = nodeAnchor(node, side, 0.5);
		const isAcross = side === 'left' || side === 'right';
		const out = isAcross ? { x: steps[side].x, y: anchor.y } : { x: anchor.x, y: steps[side].y };
		const box = {
			left: Math.min(anchor.x, out.x) - 3,
			right: Math.max(anchor.x, out.x) + 3,
			top: Math.min(anchor.y, out.y) - 3,
			bottom: Math.max(anchor.y, out.y) + 3,
		};
		const isBlocked = obstacles.some(
			(other) =>
				other.left < box.right &&
				other.right > box.left &&
				other.top < box.bottom &&
				other.bottom > box.top,
		);
		return isBlocked ? [] : [out];
	});
}

/** A slow, simple flood fill to check the router against. */
function hasClearWay(page: Page, edge: ChartEdge): boolean {
	const cell = 5;
	const source = nodeAt(page, edge.source);
	const target = nodeAt(page, edge.target);
	const others = obstaclesFor(page, edge);
	const all = [...others, ...solidOf(source).bodies, ...solidOf(target).bodies];
	const left = Math.min(...all.map((body) => body.left)) - 50;
	const top = Math.min(...all.map((body) => body.top)) - 50;
	const columns = Math.ceil((Math.max(...all.map((body) => body.right)) + 50 - left) / cell);
	const rows = Math.ceil((Math.max(...all.map((body) => body.bottom)) + 50 - top) / cell);
	const seen = new Uint8Array(columns * rows);
	for (const body of all) {
		const lastRow = Math.ceil((body.bottom + 5 - top) / cell);
		const lastColumn = Math.ceil((body.right + 5 - left) / cell);
		for (let row = Math.floor((body.top - 5 - top) / cell); row <= lastRow; row++) {
			for (let column = Math.floor((body.left - 5 - left) / cell); column <= lastColumn; column++) {
				seen[row * columns + column] = 1;
			}
		}
	}
	const cellsOf = (node: ChartNode, blocking: readonly Box[]): number[] =>
		waysOut(node, blocking)
			.map(({ x, y }) => Math.round((y - top) / cell) * columns + Math.round((x - left) / cell))
			.filter((index) => !seen[index]);
	const goals = new Set(cellsOf(target, [...others, ...solidOf(source).bodies]));
	const queue = cellsOf(source, [...others, ...solidOf(target).bodies]);
	for (const index of queue) seen[index] = 1;
	for (let index = queue.pop(); index !== undefined; index = queue.pop()) {
		if (goals.has(index)) return true;
		const column = index % columns;
		const next = [index - columns, index + columns];
		if (column > 0) next.push(index - 1);
		if (column < columns - 1) next.push(index + 1);
		for (const other of next) {
			if (other < 0 || other >= seen.length || seen[other]) continue;
			seen[other] = 1;
			queue.push(other);
		}
	}
	return false;
}

function shuffled<T>(record: Record<string, T>, seed: number): Record<string, T> {
	const random = seededRandom(seed);
	const entries = Object.entries(record).map((entry) => ({ entry, place: random() }));
	return Object.fromEntries(entries.sort((a, b) => a.place - b.place).map(({ entry }) => entry));
}

function sidesOf(routes: RouteMap, id: string): string {
	const { sourceSide, targetSide } = routeOf(routes, id);
	return `${sourceSide} to ${targetSide}`;
}

describe('routePage on made-up pages', () => {
	it.each(madeUp)('draws sound lines on a $layout page, seed $seed', ({ page }) => {
		const routes = routePage(page);
		expect(routes.size).toBe(Object.keys(page.edges).length);
		for (const [id, route] of routes) {
			const edge = page.edges[id] as ChartEdge;
			expect(isRightAngled(route.points), id).toBe(true);
			expect(route.path, id).not.toMatch(/NaN|Infinity|undefined/);
			for (const [end, side, point] of [
				[edge.source, route.sourceSide, route.points[0]],
				[edge.target, route.targetSide, route.points.at(-1)],
			] as const) {
				const node = nodeAt(page, end);
				const { x, y } = point as Point;
				const isAcross = side === 'left' || side === 'right';
				const offset = isAcross ? (y - node.y) / node.height : (x - node.x) / node.width;
				const anchor = nodeAnchor(node, side as Side, offset);
				expect(Math.hypot(anchor.x - x, anchor.y - y), `${id} ${side}`).toBeLessThan(0.1);
			}
			const obstacles = obstaclesFor(page, edge);
			if (obstacles.some((body) => crossesBox(route.points, body))) {
				expect(hasClearWay(page, edge), `${id} runs through a shape`).toBe(false);
			}
		}
	});

	it('does not depend on the order of the keys', () => {
		for (const { page, seed } of madeUp) {
			const other = {
				...page,
				nodes: shuffled(page.nodes, seed),
				edges: shuffled(page.edges, seed + 50),
			};
			const routes = routePage(page);
			for (const [id, route] of routePage(other)) expect(route).toEqual(routes.get(id));
		}
	});

	it('gives the same routes from a previous result as from nothing', () => {
		for (const { page: first, seed } of madeUp) {
			const random = seededRandom(seed + 9);
			const pick = <T>(record: Record<string, T>): T =>
				Object.values(record)[Math.floor(random() * Object.keys(record).length)] as T;
			let page = first;
			let routes = routePage(page);
			for (let step = 0; step < 10; step++) {
				const node = pick(page.nodes);
				const edge = pick(page.edges);
				const { [node.id]: _node, ...otherNodes } = page.nodes;
				const { [edge.id]: _edge, ...otherEdges } = page.edges;
				const waypoints = [{ x: random() * 900, y: random() * 700 }];
				const by = { x: Math.round(random() * 200) - 100, y: Math.round(random() * 200) - 100 };
				const same = { ...node, notes: 'Takes up the same space' };
				const changes: Page[] = [
					moveNode(page, node.id, by),
					moveNode(page, node.id, { x: by.y, y: by.x }),
					{ ...page, nodes: { ...page.nodes, [node.id]: { ...node, text: 'Other words' } } },
					{ ...page, nodes: { ...page.nodes, [node.id]: same } },
					{ ...page, nodes: otherNodes },
					{ ...page, edges: otherEdges },
					{ ...page, edges: { ...page.edges, [edge.id]: { ...edge, waypoints } } },
				];
				const next = changes[Math.floor(random() * changes.length)] as Page;
				const updated = routePage(next, { page, routes });
				expect(Object.fromEntries(updated)).toEqual(Object.fromEntries(routePage(next)));
				page = next;
				routes = updated;
			}
		}
	});
});

describe('routePage', () => {
	it('keeps the same objects for lines that a change cannot reach', () => {
		const page = randomPage(5, 'grid', 60, 60);
		const routes = routePage(page);
		expect(routePage(page, { page, routes })).toBe(routes);
		const next = routePage(moveNode(page, 'n0', { x: -40, y: -20 }), { page, routes });
		const kept = [...next].filter(([id, route]) => routes.get(id) === route);
		expect(kept.length).toBeGreaterThan(45);
		const renamed = { ...page, name: 'Other' };
		for (const [id, route] of routePage(renamed, { page, routes })) {
			expect(route).toBe(routes.get(id));
		}
	});

	it('goes straight between shapes that are nearly level', () => {
		const page = pageOf([box('a', 0, 0), box('b', 300, 9)], [line('ab', 'a', 'b')]);
		const { points } = routeOf(routePage(page), 'ab');
		expect(points).toHaveLength(2);
	});

	it('meets the middle of both sides when the shapes are visibly off level', () => {
		for (const drop of [20, 30, 40]) {
			const page = pageOf([box('a', 0, 0), box('b', 500, drop)], [line('ab', 'a', 'b')]);
			const { points } = routeOf(routePage(page), 'ab');
			expect(points).toHaveLength(4);
			expect(points[0]).toEqual({ x: 120, y: 30 });
			expect(points.at(-1)).toEqual({ x: 500, y: 30 + drop });
		}
	});

	it('goes straight past a fixed neighbour, whether that is above or below', () => {
		const nodes = [box('a', 0, 200), box('up', 400, 170), box('down', 400, 230)];
		for (const [fixed, free] of [
			['up', 'down'],
			['down', 'up'],
		] as const) {
			const pinned = line('pinned', 'a', fixed, { source: nodeEndpoint('a', 'right', 0.5) });
			const other = line('other', 'a', free, { source: nodeEndpoint('a', 'right') });
			const { points } = routeOf(routePage(pageOf(nodes, [pinned, other])), 'other');
			expect(points).toHaveLength(2);
		}
	});

	it('uses the middle of a side for one line, and spreads several without crossings', () => {
		const targets = [box('b', 400, -200), box('c', 400, 0), box('d', 400, 200)];
		const one = routePage(pageOf([box('a', 0, 0), ...targets], [line('ac', 'a', 'c')]));
		expect(routeOf(one, 'ac').points[0]).toEqual({ x: 120, y: 30 });
		const edges = ['d', 'b', 'c'].map((id) => line(`to-${id}`, 'a', id));
		const all = routePage(pageOf([box('a', 0, 0), ...targets], edges));
		const starts = ['b', 'c', 'd'].map((id) => routeOf(all, `to-${id}`).points[0] as Point);
		expect(starts.map(({ x }) => x)).toEqual([120, 120, 120]);
		const [first, second, third] = starts.map(({ y }) => y) as [number, number, number];
		expect(second - first).toBeGreaterThan(8);
		expect(third - second).toBeGreaterThan(8);
	});

	it('runs lines between the same two shapes side by side', () => {
		const nodes = [box('a', 0, 0), box('b', 400, 150)];
		const routes = routePage(pageOf(nodes, [line('one', 'a', 'b'), line('two', 'b', 'a')]));
		const one = routeOf(routes, 'one').points;
		const two = [...routeOf(routes, 'two').points].reverse();
		expect(two).toHaveLength(one.length);
		one.forEach((point, index) => {
			const other = two[index] as Point;
			const apart = Math.hypot(point.x - other.x, point.y - other.y);
			expect(apart).toBeGreaterThan(8);
			expect(apart).toBeLessThan(50);
		});
	});

	it('keeps lines apart that share a corridor', () => {
		const nodes = [0, 1, 2, 3].flatMap((row) => [
			box(`l${row}`, 0, row * 90),
			box(`r${row}`, 300, 360 + row * 90),
		]);
		const edges = [0, 1, 2, 3].map((row) => line(`e${row}`, `l${row}`, `r${row}`));
		const routes = routePage(pageOf(nodes, edges));
		const places = edges.map(({ id }) => {
			const { points } = routeOf(routes, id);
			const run = points.findIndex(({ x }, index) => index > 0 && points[index - 1]?.x === x);
			return (points[run] as Point).x;
		});
		places.sort((a, b) => a - b);
		for (let index = 1; index < places.length; index++) {
			expect((places[index] as number) - (places[index - 1] as number)).toBeGreaterThan(9);
		}
	});

	it('keeps to the sides that were asked for', () => {
		const nodes = [box('a', 0, 0), box('b', 300, 0)];
		const edge = line('ab', 'a', 'b', {
			source: { type: 'node', nodeId: 'a', side: 'left', offset: 0.25 },
			target: { type: 'node', nodeId: 'b', side: 'bottom', offset: null },
		});
		const route = routeOf(routePage(pageOf(nodes, [edge])), 'ab');
		expect(route.sourceSide).toBe('left');
		expect(route.targetSide).toBe('bottom');
		expect(route.points[0]).toEqual({ x: 0, y: 15 });
		expect(route.points[1]?.x).toBeLessThan(-10);
		expect(route.startDirection).toEqual({ x: 1, y: 0 });
		for (const id of ['a', 'b']) {
			expect(crossesBox(route.points, solidOf(nodes[id === 'a' ? 0 : 1] as ChartNode).rect)).toBe(
				false,
			);
		}
	});

	it('does not switch sides back and forth while a shape is dragged slowly past', () => {
		const nodes = [box('a', 0, 0), box('b', 500, 0), box('c', 250, -300)];
		const page = pageOf(nodes, [line('ab', 'a', 'b'), line('ac', 'a', 'c')]);
		const seen: string[] = [];
		for (let y = 0; y <= 600; y += 2) {
			const sides = sidesOf(routePage(moveNode(page, 'c', { x: 0, y })), 'ac');
			if (seen.at(-1) !== sides) seen.push(sides);
		}
		expect(new Set(seen).size).toBe(seen.length);
	});

	it('starts below the text of an icon', () => {
		const icon = box('a', 0, 0, { shape: 'aws.lambda', width: 64, height: 64, text: 'Function' });
		const routes = routePage(pageOf([icon, box('b', -28, 300)], [line('ab', 'a', 'b')]));
		const { points, sourceSide } = routeOf(routes, 'ab');
		expect(sourceSide).toBe('bottom');
		expect(points[0]?.y).toBeGreaterThan(solidOf(icon).outer.bottom);
		expect(points).toHaveLength(2);
	});

	it('goes inwards from a container to a shape inside it', () => {
		const container = box('c', 0, 0, { shape: 'aws.vpc', width: 600, height: 400 });
		const page = pageOf([container, box('a', 240, 170)], [line('ca', 'c', 'a')]);
		for (const { x, y } of routeOf(routePage(page), 'ca').points) {
			expect(x).toBeGreaterThanOrEqual(0);
			expect(x).toBeLessThanOrEqual(600);
			expect(y).toBeGreaterThanOrEqual(0);
			expect(y).toBeLessThanOrEqual(400);
		}
	});

	it('passes through every waypoint in order', () => {
		const nodes = [box('a', 0, 0), box('b', 600, 300)];
		const waypoints = [
			{ x: 200, y: 200 },
			{ x: 350, y: -80 },
			{ x: 500, y: 150 },
		];
		for (const routing of ['orthogonal', 'straight', 'curved'] as const) {
			const page = pageOf(nodes, [line('ab', 'a', 'b', { routing, waypoints })]);
			const { points } = routeOf(routePage(page), 'ab');
			if (routing === 'orthogonal') expect(isRightAngled(points)).toBe(true);
			else expect(points.slice(1, -1)).toEqual(waypoints);
			let from = 0;
			for (const waypoint of waypoints) {
				const found = points.findIndex(
					(to, index) =>
						index > from - 1 && index > 0 && isOnRun(waypoint, points[index - 1] as Point, to),
				);
				expect(found, routing).toBeGreaterThan(0);
				from = found;
			}
		}
	});

	it('draws a loop outside its shape', () => {
		const node = box('a', 0, 0);
		for (const routing of ['orthogonal', 'straight', 'curved'] as const) {
			const page = pageOf([node], [line('aa', 'a', 'a', { routing, text: 'again' })]);
			const { points, path, sourceSide, targetSide, labelPoint } = routeOf(routePage(page), 'aa');
			const [start, end] = [points[0], points.at(-1)] as [Point, Point];
			expect(sourceSide).not.toBe(targetSide);
			const drawn = routing === 'curved' ? traceCubics(path, start, end).points : points;
			expect(crossesBox(drawn, solidOf(node).rect), routing).toBe(false);
			expect(labelPoint.y < 0 || labelPoint.x > 120).toBe(true);
		}
	});

	it('copes with ends that touch, overlap, float or are missing', () => {
		const free = (x: number, y: number): ChartEdge['source'] => ({ type: 'point', x, y });
		const nodes = [box('a', 0, 0), box('b', 120, 0), box('c', 60, 30), box('d', 0, 0)];
		const edges = (['orthogonal', 'straight', 'curved'] as const).flatMap((routing) => [
			line(`touch-${routing}`, 'a', 'b', { routing }),
			line(`overlap-${routing}`, 'a', 'c', { routing, text: 'text' }),
			line(`same-place-${routing}`, 'a', 'd', { routing }),
			line(`missing-${routing}`, 'a', 'gone', { routing }),
			line(`free-${routing}`, 'a', 'a', { routing, target: free(400, 300) }),
			line(`dot-${routing}`, 'a', 'a', { routing, source: free(9, 9), target: free(9, 9) }),
			line(`inside-${routing}`, 'a', 'a', { routing, source: free(60, 30) }),
		]);
		const routes = routePage(pageOf(nodes, edges));
		expect(routes.size).toBe(edges.length - 3);
		expect(routes.has('missing-straight')).toBe(false);
		for (const [id, route] of routes) {
			expect(route.points.length, id).toBeGreaterThanOrEqual(2);
			expect(JSON.stringify(route), id).not.toMatch(/null,"y"|NaN/);
			for (const { x, y } of [route.startDirection, route.endDirection]) {
				expect(Math.hypot(x, y), id).toBeCloseTo(1, 2);
			}
			if (id.endsWith('orthogonal')) expect(isRightAngled(route.points), id).toBe(true);
		}
		expect(routeOf(routes, 'free-orthogonal').points.at(-1)).toEqual({ x: 400, y: 300 });
		expect(routeOf(routes, 'free-orthogonal').targetSide).toBeNull();
	});

	it('stops the path short of a hollow marker but not the points', () => {
		const nodes = [box('a', 0, 0), box('b', 300, 0)];
		const page = pageOf(nodes, [line('ab', 'a', 'b', { endMarker: 'triangle' })]);
		const { path, points } = routeOf(routePage(page), 'ab');
		expect(points.at(-1)).toEqual({ x: 300, y: 30 });
		const end = Number(path.match(/L([\d.]+) [\d.]+$/)?.[1]);
		expect(end).toBeLessThan(296);
		expect(end).toBeGreaterThan(270);
	});

	it('puts text in the clear, or where it was dragged to', () => {
		const nodes = [box('a', 0, 0), box('b', 600, 0), box('c', 240, 45, { text: 'Between' })];
		const page = pageOf(nodes, [line('ab', 'a', 'b', { text: 'calls' })]);
		const { labelPoint } = routeOf(routePage(page), 'ab');
		const isOverC = labelPoint.x > 225 && labelPoint.x < 375 && labelPoint.y > 36;
		expect(isOverC).toBe(false);
		const placed = pageOf(nodes.slice(0, 2), [line('ab', 'a', 'b', { labelPosition: 0.25 })]);
		expect(routeOf(routePage(placed), 'ab').labelPoint).toEqual({ x: 240, y: 30 });
	});

	describe('with a container in the way', () => {
		const container = box('c', 0, 100, {
			shape: 'aws.private-subnet',
			width: 300,
			height: 300,
			text: 'Private data subnet',
		});
		const title = solidOf(container).title as Box;
		const middle = (title.left + title.right) / 2;
		const above = box('a', middle - 30, 0, { width: 60, height: 40 });
		const inside = box('b', middle - 30, 220, { width: 60, height: 60 });

		it('moves a straight line off the title', () => {
			const wide = { x: middle - 150, width: 300 };
			const nodes = [container, { ...above, ...wide }, { ...inside, ...wide }];
			const { points } = routeOf(routePage(pageOf(nodes, [line('ab', 'a', 'b')])), 'ab');
			expect(crossesBox(points, title)).toBe(false);
			expect(points).toHaveLength(2);
		});

		it('crosses the title when the way round is much longer', () => {
			const wall = box('wall', -900, 100, { ...container, id: 'wall', x: -900, width: 2_400 });
			const wide = solidOf({ ...wall, text: 'Private data subnet '.repeat(12) });
			const node = wide.node;
			const at = ((wide.title as Box).left + (wide.title as Box).right) / 2;
			const nodes = [node, { ...above, x: at - 30 }, { ...inside, x: at - 30 }];
			const { points } = routeOf(routePage(pageOf(nodes, [line('ab', 'a', 'b')])), 'ab');
			expect(crossesBox(points, wide.title as Box)).toBe(true);
			expect(points).toHaveLength(2);
		});

		it('keeps text well clear of the border on a short line', () => {
			for (const [outside, within] of [
				[50, 40],
				[70, 60],
				[70, 100],
			] as const) {
				const nodes = [
					container,
					{ ...above, x: 210, y: container.y - outside - above.height },
					{ ...inside, x: 210, y: container.y + within },
				];
				const page = pageOf(nodes, [line('ab', 'a', 'b', { text: 'HTTPS' })]);
				const { labelPoint } = routeOf(routePage(page), 'ab');
				expect(Math.abs(labelPoint.y - container.y), `${outside}`).toBeGreaterThan(15);
			}
		});

		it('gives the same routes from a previous result when a title changes or moves', () => {
			const nodes = [container, above, inside];
			const page = pageOf(nodes, [line('ab', 'a', 'b', { text: 'reads' })]);
			const routes = routePage(page);
			const changes = [{ text: '' }, { text: 'Data' }, { x: -200 }, { y: 130 }, { x: 40 }];
			for (const change of changes) {
				const next = pageOf(
					[{ ...container, ...change }, above, inside],
					Object.values(page.edges),
				);
				const again = routePage(next, { page, routes });
				expect(again, JSON.stringify(change)).toEqual(routePage(next));
				expect(routePage(page, { page: next, routes: again })).toEqual(routes);
			}
		});
	});

	it('knows the shapes that these tests rely on', () => {
		expect(getShape('aws.lambda').kind).toBe('icon');
		expect(getShape('aws.vpc').kind).toBe('container');
	});
});

function isOnRun(point: Point, from: Point, to: Point): boolean {
	const around = Math.hypot(point.x - from.x, point.y - from.y);
	const rest = Math.hypot(point.x - to.x, point.y - to.y);
	return around + rest - Math.hypot(to.x - from.x, to.y - from.y) < 0.01;
}
