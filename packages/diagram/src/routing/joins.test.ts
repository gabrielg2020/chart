import { describe, expect, it } from 'vitest';
import { edgeTextSize } from '../geometry/edgeText.ts';
import type { ChartEdge, Endpoint, Point, Side } from '../model/schema.ts';
import { routePage } from './routePage.ts';
import { box, crossesBox, line, moveNode, pageOf, routeOf } from './testing.ts';

function at(nodeId: string, side: Side): Endpoint {
	return { type: 'node', nodeId, side, offset: 0.5 };
}

function turnOf(points: readonly Point[]): number | undefined {
	const index = points.findIndex((point, step) => point.x === points[step + 1]?.x);
	return points[index]?.x;
}

function columnOf(x: number, count: number, prefix: string): ReturnType<typeof box>[] {
	return Array.from({ length: count }, (_, row) => box(`${prefix}${row}`, x, row * 100));
}

describe('lines that end in the same place', () => {
	const question = box('q', 300, 100);

	it('leave as one line and turn off together', () => {
		const edges = [0, 1, 2].map((row) =>
			line(`e${row}`, 'q', `r${row}`, { source: at('q', 'right') }),
		);
		const routes = routePage(pageOf([question, ...columnOf(600, 3, 'r')], edges));
		const [up, ahead, down] = edges.map(({ id }) => routeOf(routes, id).points);
		expect(ahead).toHaveLength(2);
		expect(up?.[0]).toEqual(ahead?.[0]);
		expect(down?.[0]).toEqual(ahead?.[0]);
		expect(turnOf(up as Point[])).toBeDefined();
		expect(turnOf(up as Point[])).toBe(turnOf(down as Point[]));
	});

	it('arrive as one line, also from five boxes', () => {
		const edges = [0, 1, 2, 3, 4].map((row) =>
			line(`e${row}`, `l${row}`, 'q', { target: at('q', 'left') }),
		);
		const target = box('q', 300, 200);
		const routes = routePage(pageOf([target, ...columnOf(0, 5, 'l')], edges));
		const turns = [0, 1, 3, 4].map((row) => turnOf(routeOf(routes, `e${row}`).points));
		expect(new Set(turns).size).toBe(1);
		for (const { id } of edges) {
			expect(routeOf(routes, id).points.at(-1)).toEqual({ x: 300, y: 230 });
		}
	});

	it('turn off where the nearest one does when the shapes are at different distances', () => {
		const nodes = [question, box('near', 540, 0), box('far', 900, 300)];
		const edges = ['near', 'far'].map((id) =>
			line(id, 'q', id, {
				source: at('q', 'right'),
				target: { type: 'node', nodeId: id, side: 'left', offset: null },
			}),
		);
		const routes = routePage(pageOf(nodes, edges));
		expect(turnOf(routeOf(routes, 'near').points)).toBe(480);
		expect(turnOf(routeOf(routes, 'far').points)).toBe(480);
	});

	it('do not run through a shape to turn off together', () => {
		const wall = box('wall', 560, 250, { width: 60, height: 140 });
		const nodes = [question, box('near', 540, 0), box('far', 900, 300), wall];
		const edges = ['near', 'far'].map((id) => line(id, 'q', id, { source: at('q', 'right') }));
		const { points } = routeOf(routePage(pageOf(nodes, edges)), 'far');
		expect(crossesBox(points, { left: 560, top: 250, right: 620, bottom: 390 })).toBe(false);
	});

	it('share their way when one arrives and the other leaves', () => {
		const nodes = [box('from', 0, 100), question, box('back', 0, -100)];
		const edges = [
			line('in', 'from', 'q', { target: at('q', 'left') }),
			line('out', 'q', 'back', { source: at('q', 'left'), target: at('back', 'right') }),
		];
		const routes = routePage(pageOf(nodes, edges));
		expect(routeOf(routes, 'in').points).toEqual([
			{ x: 120, y: 130 },
			{ x: 300, y: 130 },
		]);
		expect(routeOf(routes, 'out').points[0]).toEqual({ x: 300, y: 130 });
		expect(routeOf(routes, 'out').points[1]?.y).toBe(130);
	});

	it('keep other lines at a distance', () => {
		const nodes = [question, ...columnOf(600, 3, 'r'), box('a', 300, 0), box('b', 600, 300)];
		const joined = [0, 2].map((row) =>
			line(`e${row}`, 'q', `r${row}`, { source: at('q', 'right') }),
		);
		const routes = routePage(pageOf(nodes, [...joined, line('other', 'a', 'b')]));
		const own = turnOf(routeOf(routes, 'e0').points) as number;
		expect(turnOf(routeOf(routes, 'e2').points)).toBe(own);
		expect(Math.abs(own - (turnOf(routeOf(routes, 'other').points) as number))).toBeGreaterThan(9);
	});

	it('put each text where only its own line runs', () => {
		const edges = [0, 1, 2, 3, 4].map((row) =>
			line(`e${row}`, 'q', `r${row}`, { source: at('q', 'right'), text: 'text' }),
		);
		const nodes = [box('q', 300, 200), ...columnOf(620, 5, 'r')];
		const routes = routePage(pageOf(nodes, edges));
		for (const [row, { id }] of edges.entries()) {
			expect(routeOf(routes, id).labelPoint.y, id).toBe(row * 100 + 30);
		}
	});

	it('split up soon enough for a long text to fit on its own part', () => {
		const text = 'a rather long answer';
		const edges = [0, 1, 2].map((row) =>
			line(`e${row}`, 'q', `r${row}`, { source: at('q', 'right'), text }),
		);
		const routes = routePage(pageOf([question, ...columnOf(640, 3, 'r')], edges));
		const turn = turnOf(routeOf(routes, 'e0').points) as number;
		expect(turnOf(routeOf(routes, 'e2').points)).toBe(turn);
		for (const [row, edge] of edges.entries()) {
			const { labelPoint } = routeOf(routes, edge.id);
			expect(labelPoint.y).toBe(row * 100 + 30);
			expect(labelPoint.x - edgeTextSize(edge).width / 2).toBeGreaterThan(turn);
		}
	});

	it('come out the same from a previous result', () => {
		const edges = [0, 1, 2].map((row) =>
			line(`e${row}`, 'q', `r${row}`, { source: at('q', 'right') }),
		);
		const page = pageOf([question, ...columnOf(600, 3, 'r')], edges);
		const moved = moveNode(page, 'r0', { x: 60, y: -40 });
		expect(routePage(moved, { page, routes: routePage(page) })).toEqual(routePage(moved));
	});

	it('stay apart when nobody put them in one place', () => {
		const side = (edge: ChartEdge): ChartEdge => ({
			...edge,
			source: { type: 'node', nodeId: 'q', side: 'right', offset: null },
		});
		const edges = [0, 2].map((row) => side(line(`e${row}`, 'q', `r${row}`)));
		const routes = routePage(pageOf([question, ...columnOf(600, 3, 'r')], edges));
		expect(routeOf(routes, 'e0').points[0]).not.toEqual(routeOf(routes, 'e2').points[0]);
	});
});
