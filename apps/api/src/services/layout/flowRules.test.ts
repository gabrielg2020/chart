import {
	type ChartEdge,
	type ChartNode,
	createEdge,
	createNode,
	createPage,
	edgeTextLayout,
	nodeEndpoint,
	nodeRect,
	type Page,
	type Point,
	type Rect,
	rectCentre,
	routePage,
} from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { arrangePage, type LayoutPageOptions } from './arrangePage.ts';

type LineInput = [from: string, to: string, text?: string];

/** `?` in front makes a question, `lane:` or `group:` a frame, and `x in y` puts x inside y. */
function pageOf(names: readonly string[], lines: readonly LineInput[]): Page {
	const nodes = names.map((name) => {
		const [own = '', parentId = null] = name.split(' in ');
		const id = own.replace(/^\?|^lane:|^group:/, '');
		const shape = own.startsWith('?')
			? 'general.decision'
			: own.startsWith('lane:')
				? 'general.lane-horizontal'
				: own.startsWith('group:')
					? 'general.container'
					: 'general.process';
		return createNode({ id, shape, text: id, parentId });
	});
	const edges = lines.map(([from, to, text = '']) =>
		createEdge({
			id: `${from}-${to}`,
			source: nodeEndpoint(from),
			target: nodeEndpoint(to),
			text,
		}),
	);
	return createPage({
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	});
}

const toTheRight = { direction: 'right', spacing: 'normal' } as const;
const downwards = { direction: 'down', spacing: 'normal' } as const;

/** Arranges a page and holds it to staying as it is when that is done again. */
async function arrange(
	names: readonly string[],
	lines: readonly LineInput[],
	options: LayoutPageOptions = toTheRight,
): Promise<{
	at: (id: string) => Point;
	rect: (id: string) => Rect;
	ends: (id: string) => { from: Point; to: Point; sides: string };
	page: Page;
}> {
	const page = await arrangePage(pageOf(names, lines), options);
	expect(await arrangePage(page, options)).toBe(page);
	const routes = routePage(page);
	const rect = (id: string): Rect => nodeRect(page.nodes[id] as ChartNode);
	return {
		page,
		rect,
		at: (id) => rectCentre(rect(id)),
		ends: (id) => {
			const route = routes.get(id);
			const points = route?.points ?? [];
			return {
				from: points[0] as Point,
				to: points.at(-1) as Point,
				sides: `${route?.sourceSide} to ${route?.targetSide}`,
			};
		},
	};
}

describe('arranging a simple flow', () => {
	it('keeps the main path straight, with side steps right below their questions', async () => {
		const { at, ends } = await arrange(
			['a', '?b', 'c', '?d', 'e', 'x', 'y'],
			[
				['a', 'b'],
				['b', 'c', 'yes'],
				['b', 'x', 'no'],
				['c', 'd'],
				['d', 'e', 'yes'],
				['d', 'y', 'no'],
			],
		);
		for (const id of ['b', 'c', 'd', 'e']) expect(at(id).y).toBeCloseTo(at('a').y, 0);
		expect(at('x').x).toBeCloseTo(at('b').x, 0);
		expect(at('y').x).toBeCloseTo(at('d').x, 0);
		expect(ends('b-x').sides).toBe('bottom to top');
	});

	it('lets three or more lines leave as one and come together as one', async () => {
		const { at, ends } = await arrange(
			['a', 'b', 'c', 'd', 'e'],
			[
				['a', 'b'],
				['a', 'c'],
				['a', 'd'],
				['b', 'e'],
				['c', 'e'],
				['d', 'e'],
			],
		);
		expect(at('c').y).toBeCloseTo(at('a').y, 0);
		expect(at('e').y).toBeCloseTo(at('a').y, 0);
		expect(at('d').y - at('c').y).toBeCloseTo(at('c').y - at('b').y, 0);
		expect(ends('a-b').from).toEqual(ends('a-d').from);
		expect(ends('b-e').to).toEqual(ends('d-e').to);
	});

	it('lines up the texts of a fan just before the shapes', async () => {
		const names = ['b', 'c', 'd', 'e', 'f'];
		const { page } = await arrange(
			['?a', ...names],
			names.map((name): LineInput => ['a', name, 'M']),
		);
		const routes = routePage(page);
		const texts = names.map((name) => {
			const id = `a-${name}`;
			const route = routes.get(id);
			const covers = route && edgeTextLayout(page.edges[id] as ChartEdge, route).covers;
			return rectCentre(covers as Rect);
		});
		const across = texts.map(({ x }) => x);
		expect(Math.max(...across) - Math.min(...across)).toBeLessThan(10);
		for (const [index, name] of names.entries()) {
			expect(texts[index]?.y).toBeCloseTo(rectCentre(nodeRect(page.nodes[name] as ChartNode)).y, 0);
		}
	});

	it('puts a step that leads back above the shape it returns to', async () => {
		const { at, ends } = await arrange(
			['a', 'b', '?c', 'fix', 'd'],
			[
				['a', 'b'],
				['b', 'c'],
				['c', 'd', 'yes'],
				['c', 'fix', 'no'],
				['fix', 'b'],
			],
		);
		expect(at('fix').x).toBeCloseTo(at('b').x, 0);
		expect(at('fix').y).toBeLessThan(at('b').y);
		expect(ends('c-fix').sides).toBe('top to right');
		expect(ends('fix-b').sides).toBe('bottom to top');
	});

	it('runs a shorter path below the longer one, centred under it', async () => {
		const { at, ends } = await arrange(
			['a', 'b', 'c', 'd', 'e', 'short'],
			[
				['a', 'b'],
				['b', 'c'],
				['c', 'd'],
				['d', 'e'],
				['a', 'short'],
				['short', 'e'],
			],
		);
		expect(at('short').x).toBeCloseTo((at('a').x + at('e').x) / 2, 0);
		expect(at('short').y).toBeGreaterThan(at('a').y);
		expect(ends('a-short').sides).toBe('bottom to left');
		expect(ends('short-e').sides).toBe('right to bottom');
	});

	it('keeps the first of two lists in order and moves the second to suit', async () => {
		const { at, ends } = await arrange(
			['mon', 'tue', 'wed', 'thu', 'ana', 'ben', 'cat', 'dee'],
			[
				['mon', 'cat'],
				['tue', 'ana'],
				['wed', 'dee'],
				['thu', 'ben'],
				['mon', 'dee'],
				['wed', 'ana'],
			],
		);
		const inOrder = (ids: string[]): string[] => ids.toSorted((a, b) => at(a).y - at(b).y);
		expect(inOrder(['thu', 'wed', 'tue', 'mon'])).toEqual(['mon', 'tue', 'wed', 'thu']);
		expect(inOrder(['ana', 'ben', 'cat', 'dee'])).toEqual(['cat', 'dee', 'ana', 'ben']);
		expect(ends('mon-cat').from).toEqual(ends('mon-dee').from);
		expect(ends('mon-dee').to).not.toEqual(ends('wed-dee').to);
	});

	it('centres every parent over its children', async () => {
		const { at, ends } = await arrange(
			['a', 'b', 'c', 'd', 'e', 'f'],
			[
				['a', 'b'],
				['a', 'c'],
				['b', 'd'],
				['b', 'e'],
				['c', 'f'],
			],
			downwards,
		);
		expect(at('b').x).toBeCloseTo((at('d').x + at('e').x) / 2, 0);
		expect(at('a').x).toBeCloseTo((at('b').x + at('c').x) / 2, 0);
		expect(ends('b-d').from).toEqual(ends('b-e').from);
	});

	it('reads down in two columns, with the way back round the outside', async () => {
		const { at, ends } = await arrange(
			['a', '?b', 'c', 'd', '?e', 'f', 'g'],
			[
				['a', 'b'],
				['b', 'd', 'yes'],
				['b', 'c', 'no'],
				['d', 'e'],
				['e', 'g', 'yes'],
				['e', 'f', 'no'],
				['f', 'd'],
				['c', 'g'],
			],
			downwards,
		);
		for (const id of ['b', 'c', 'g']) expect(at(id).x).toBeCloseTo(at('a').x, 0);
		for (const id of ['e', 'f']) expect(at(id).x).toBeCloseTo(at('d').x, 0);
		expect(at('d').y).toBeCloseTo(at('c').y, 0);
		expect(ends('f-d').sides).toBe('right to right');
		expect(ends('e-g').to).toEqual(ends('c-g').to);
	});
});

describe('arranging frames', () => {
	it('stacks lanes at full length, with one column for each step', async () => {
		const { at, rect } = await arrange(
			['lane:us', 'lane:idle', 'lane:them', 'a in us', 'b in them', 'c in us'],
			[
				['a', 'b'],
				['b', 'c'],
			],
		);
		const lanes = ['us', 'idle', 'them'].map(rect);
		for (const [index, lane] of lanes.entries()) {
			expect(lane.x).toBeCloseTo(lanes[0]?.x as number, 0);
			expect(lane.width).toBeCloseTo(lanes[0]?.width as number, 0);
			const before = lanes[index - 1];
			if (before) expect(lane.y).toBeCloseTo(before.y + before.height, 0);
		}
		expect(at('a').x).toBeLessThan(at('b').x);
		expect(at('b').x).toBeLessThan(at('c').x);
	});

	it('lines up the tops and rows of groups that lead from one to the next', async () => {
		const { at, rect, ends } = await arrange(
			[
				'group:before',
				'group:day',
				'group:after',
				'a in before',
				'b in before',
				'c in day',
				'd in day',
				'e in after',
				'f in after',
			],
			[
				['a', 'c'],
				['b', 'd'],
				['c', 'd'],
				['d', 'e'],
				['d', 'f'],
			],
		);
		expect(rect('day').y).toBeCloseTo(rect('before').y, 0);
		expect(rect('after').y).toBeCloseTo(rect('before').y, 0);
		for (const id of ['c', 'd', 'e']) expect(at(id).y).toBeCloseTo(at('a').y, 0);
		expect(at('f').y).toBeCloseTo(at('b').y, 0);
		expect(ends('b-d').sides).toBe('right to bottom');
		expect(ends('d-f').from).toEqual(ends('b-d').to);
	});
});

describe('sides that were asked for', () => {
	const asked = (): Page => {
		const page = pageOf(['a', 'b'], [['a', 'b']]);
		const edge = page.edges['a-b'] as ChartEdge;
		const source = nodeEndpoint('a', 'top', 0.5);
		return { ...page, edges: { 'a-b': { ...edge, source } } };
	};

	it('are kept on a new page', async () => {
		const page = await arrangePage(asked(), { ...toTheRight, isNew: true });
		expect(page.edges['a-b']?.source).toEqual(nodeEndpoint('a', 'top', 0.5));
	});

	it('are chosen again when shapes that were placed move', async () => {
		const page = await arrangePage(asked(), toTheRight);
		expect(page.edges['a-b']?.source).toMatchObject({ side: 'right' });
	});
});

describe('lines between lanes', () => {
	const lanes = ['lane:one', 'lane:two', 'lane:three'];

	it('leave a question from different corners when they go different ways', async () => {
		const { ends } = await arrange(
			[...lanes, 'a in one', '?b in two', 'c in one', 'd in three'],
			[
				['a', 'b'],
				['b', 'c', 'no'],
				['b', 'd', 'yes'],
			],
		);
		expect(ends('b-c').sides).toBe('top to left');
		expect(ends('b-d').sides).toBe('bottom to left');
	});

	it('go back over the shapes in their lane, with room to do so', async () => {
		const { ends, rect, page } = await arrange(
			[...lanes, 'a in one', 'b in one', 'c in one', 'd in two', 'e in three'],
			[
				['a', 'b'],
				['b', 'c'],
				['c', 'd'],
				['d', 'e'],
				['c', 'a', 'again'],
			],
		);
		expect(ends('c-a').sides).toBe('top to top');
		const highest = Math.min(...(routePage(page).get('c-a')?.points ?? []).map(({ y }) => y));
		expect(highest).toBeGreaterThan(rect('one').y);
		expect(highest).toBeLessThan(rect('b').y);
	});
});

describe('a heading', () => {
	const lanes = ['lane:one', 'lane:two', 'a in one', 'b in two', 'c in one'];
	const lines: LineInput[] = [
		['a', 'b'],
		['b', 'c'],
	];
	const withText = (index: number): Page => {
		const page = pageOf(lanes, lines);
		const nodes = Object.values(page.nodes);
		nodes.splice(index, 0, createNode({ id: 'text', shape: 'general.text', text: 'Orders' }));
		return { ...page, nodes: Object.fromEntries(nodes.map((node) => [node.id, node])) };
	};
	const rectIn = (page: Page, id: string): Rect => nodeRect(page.nodes[id] as ChartNode);

	it('listed first goes above the chart and leaves lanes stacked', async () => {
		const page = await arrangePage(withText(0), { ...toTheRight, isNew: true });
		const [text, one, two] = ['text', 'one', 'two'].map((id) => rectIn(page, id)) as [
			Rect,
			Rect,
			Rect,
		];
		expect(text.y + text.height).toBeLessThan(one.y);
		expect(two).toMatchObject({ x: one.x, y: one.y + one.height, width: one.width });
		expect(await arrangePage(page, toTheRight)).toBe(page);
	});

	it('listed last is a note, and goes below', async () => {
		const page = await arrangePage(withText(5), { ...toTheRight, isNew: true });
		const two = rectIn(page, 'two');
		expect(rectIn(page, 'text').y).toBeGreaterThan(two.y + two.height);
		expect(await arrangePage(page, toTheRight)).toBe(page);
	});
});

describe('room for texts', () => {
	it('on a loop does not push steps apart that have room above them already', async () => {
		const { rect } = await arrange(
			['a', 'b', 'c', 'd'],
			[
				['a', 'b'],
				['b', 'c'],
				['c', 'd'],
				['c', 'b', 'no, try again'],
			],
		);
		const gap = (from: string, to: string): number => rect(to).x - rect(from).x - rect(from).width;
		expect(gap('b', 'c')).toBeCloseTo(gap('a', 'b'), 0);
		expect(gap('c', 'd')).toBeCloseTo(gap('a', 'b'), 0);
	});
});

/** A small generator that gives the same numbers for the same seed. */
function randomFrom(seed: number): () => number {
	let state = seed * 7_919 + 13;
	return () => {
		state = (state * 1_664_525 + 1_013_904_223) >>> 0;
		return state / 2 ** 32;
	};
}

describe('arranging random flows', () => {
	it('never puts shapes on each other, and leaves an arranged page alone', async () => {
		for (let seed = 1; seed <= 60; seed += 1) {
			const random = randomFrom(seed);
			const count = 3 + Math.floor(random() * 12);
			const frame = [null, 'lane', 'group'][seed % 3];
			const frames = frame ? ['one', 'two'] : [];
			const names = Array.from({ length: count }, (_, index) => {
				const inside = frame ? ` in ${frames[Math.floor(random() * 2)]}` : '';
				return `${random() < 0.3 ? '?' : ''}n${index}${inside}`;
			});
			const lines = new Map<string, LineInput>();
			for (let index = 1; index < count * 1.3; index += 1) {
				const to = index < count ? index : Math.floor(random() * count);
				const from = index < count ? Math.floor(random() * index) : Math.floor(random() * count);
				if (from !== to)
					lines.set(`${from} ${to}`, [`n${from}`, `n${to}`, random() < 0.3 ? 'yes' : '']);
			}
			const options = {
				direction: (['right', 'down', 'left', 'up'] as const)[seed % 4] ?? 'right',
				spacing: 'normal',
			} as const;
			const { page } = await arrange(
				[...frames.map((name) => `${frame}:${name}`), ...names],
				[...lines.values()],
				options,
			);
			const rects = Object.values(page.nodes)
				.filter(({ id }) => id.startsWith('n'))
				.map(nodeRect);
			const overlapping = rects.filter((a, index) =>
				rects
					.slice(index + 1)
					.some(
						(b) =>
							a.x < b.x + b.width &&
							b.x < a.x + a.width &&
							a.y < b.y + b.height &&
							b.y < a.y + a.height,
					),
			);
			expect(overlapping, `seed ${seed}`).toEqual([]);
		}
	}, 60_000);
});
