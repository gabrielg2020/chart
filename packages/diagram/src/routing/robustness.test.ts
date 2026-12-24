import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { Page } from '../model/schema.ts';
import { effortFor, workDone } from './effort.ts';
import { routePage } from './routePage.ts';
import { box, isRightAngled, line, moveNode, pageOf, randomPage, wildPage } from './testing.ts';
import type { RouteMap } from './types.ts';

const pages = 300;
const pageLimit = 5_000;

/** Stops an endless loop as well, which the time limit of a test cannot do. */
function routeInTime(page: Page): RouteMap {
	return runInNewContext('route()', { route: () => routePage(page) }, { timeout: pageLimit });
}

function faultsIn(page: Page): string[] {
	const routes = routeInTime(page);
	return Object.values(page.edges).flatMap((edge) => {
		const route = routes.get(edge.id);
		if (!route || route.points.length < 2) return [`${edge.id} is missing`];
		const places = [...route.points, route.labelPoint, route.startDirection, route.endDirection];
		if (!places.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))) {
			return [`${edge.id} is nowhere`];
		}
		const isSquare = edge.routing !== 'orthogonal' || isRightAngled(route.points);
		return isSquare ? [] : [`${edge.id} slants`];
	});
}

describe('routePage on pages that nobody would draw', () => {
	it('finishes in time with every line in place', { timeout: 120_000 }, () => {
		const faults: string[] = [];
		for (let seed = 1; seed <= pages; seed++) {
			try {
				faults.push(...faultsIn(wildPage(seed)).map((fault) => `page ${seed}: ${fault}`));
			} catch (error) {
				faults.push(`page ${seed}: ${error}`);
			}
		}
		expect(faults).toEqual([]);
	});

	it('finishes a line from a shape to the same side of itself under another shape', () => {
		const page = pageOf(
			[
				box('a', 0, 0, { shape: 'aws.lambda', width: 180, height: 120 }),
				box('b', -60, -40, { width: 200, height: 90 }),
			],
			[
				line('a-a', 'a', 'a', {
					source: { type: 'node', nodeId: 'a', side: 'right', offset: null },
					target: { type: 'node', nodeId: 'a', side: 'right', offset: null },
				}),
			],
		);
		expect(faultsIn(page)).toEqual([]);
	});
});

describe('routePage on pages with very many lines', () => {
	it('puts a limit on the work for each line', { timeout: 60_000 }, () => {
		const lineCount = 2_001;
		const page = randomPage(3, 'random', 400, lineCount);
		const before = workDone.steps;
		expect(faultsIn(page)).toEqual([]);
		const perLine = (workDone.steps - before) / lineCount;
		expect(perLine).toBeLessThan(20_000);
	});

	it('holds nothing back on a page with up to 500 lines', () => {
		expect(effortFor(500)).toBe(effortFor(1));
		expect(effortFor(500).steps).toBe(Number.POSITIVE_INFINITY);
		expect(effortFor(501)).not.toBe(effortFor(500));
	});

	it('gives the same routes from a previous result on both sides of a limit', {
		timeout: 60_000,
	}, () => {
		const page = randomPage(3, 'random', 200, 501);
		const edges = Object.values(page.edges);
		const nodes = Object.values(page.nodes);
		const fewer = pageOf(nodes, edges.slice(1));
		const moved = moveNode(page, 'n0', { x: 77, y: 0 });
		const routes = routePage(page);
		const fewerRoutes = routePage(fewer);
		const changed = [...fewerRoutes].filter(([id, { path }]) => routes.get(id)?.path !== path);
		expect(changed.length).toBeGreaterThan(20);
		expect(routePage(fewer, { page, routes })).toEqual(fewerRoutes);
		expect(routePage(page, { page: fewer, routes: fewerRoutes })).toEqual(routes);
		expect(routePage(moved, { page, routes })).toEqual(routePage(moved));
	});
});
