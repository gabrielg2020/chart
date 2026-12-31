import {
	type ChartEdge,
	type ChartNode,
	ColourSchema,
	createEdge,
	createPage,
	Limits,
	nodeEndpoint,
	nodeOuterRect,
	type Page,
	PageSchema,
	PaletteNames,
	patchEdges,
	rectContainsRect,
	rectsOverlap,
} from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { PageEditSchema, ShapeStyleInputSchema } from './input.ts';
import { checkPage } from './pageCheck.ts';
import { editPage, PageEditError, type PageEditResult } from './pageEdit.ts';

function edit(page: Page, request: object): PageEditResult {
	return editPage(page, PageEditSchema.parse(request), { placeNewShapes: true });
}

function problemsOf(page: Page, request: object): string[] {
	try {
		edit(page, request);
	} catch (error) {
		if (error instanceof PageEditError) return error.problems;
		throw error;
	}
	return [];
}

function vpcPage(): Page {
	return edit(createPage(), {
		addShapes: [
			{ id: 'vpc', shape: 'aws.vpc', x: 0, y: 0, width: 500, height: 300 },
			{ id: 'api', shape: 'aws.lambda', inside: 'vpc', x: 60, y: 100, text: 'Lambda\norders' },
			{ id: 'db', shape: 'aws.dynamodb', x: 700, y: 100 },
		],
		addLines: [{ id: 'reads', from: 'api', to: 'db', text: 'reads' }],
	}).page;
}

describe('editPage', () => {
	it('builds a valid page', () => {
		const page = vpcPage();
		expect(PageSchema.parse(page)).toEqual(page);
		expect(page.nodes.api?.parentId).toBe('vpc');
		expect(page.edges.reads).toMatchObject({ text: 'reads', endMarker: 'arrow' });
		expect(checkPage(page)).toEqual([]);
	});

	it('reports every problem at once and suggests real shapes', () => {
		const problems = problemsOf(vpcPage(), {
			addShapes: [
				{ shape: 'aws.lambada' },
				{ id: 'api', shape: 'aws.sqs' },
				{ id: 'x', shape: 'aws.sqs', inside: 'db' },
				{ id: 'y', shape: 'aws.sqs', inside: 'nowhere' },
			],
			addLines: [{ from: 'api', to: 'missing' }],
			remove: ['also-missing'],
		});
		expect(problems).toHaveLength(6);
		expect(problems.join('\n')).toContain('aws.dynamodb is not a container');
	});

	it('suggests the shape that was probably meant', () => {
		expect(problemsOf(createPage(), { addShapes: [{ shape: 'aws.lambda-service' }] })[0]).toMatch(
			/There is no shape called/,
		);
		expect(problemsOf(createPage(), { addShapes: [{ shape: 'gcp.lambda' }] })[0]).toContain(
			'aws.lambda',
		);
	});

	it('refuses to touch what the owner has locked', () => {
		const page = vpcPage();
		const locked: Page = {
			...page,
			nodes: { ...page.nodes, db: { ...(page.nodes.db as ChartNode), locked: true } },
		};
		expect(problemsOf(locked, { updateShapes: [{ id: 'db', x: 5 }] })).toHaveLength(1);
		expect(problemsOf(locked, { remove: ['db'] })).toHaveLength(1);
	});

	it('refuses a container inside itself', () => {
		const page = edit(vpcPage(), {
			addShapes: [
				{
					id: 'subnet',
					shape: 'aws.private-subnet',
					inside: 'vpc',
					x: 250,
					y: 80,
					width: 200,
					height: 180,
				},
			],
		}).page;
		expect(problemsOf(page, { updateShapes: [{ id: 'vpc', inside: 'subnet' }] })).toHaveLength(1);
	});

	it('understands American spelling and refuses unknown fields', () => {
		const { page } = edit(vpcPage(), { updateShapes: [{ id: 'db', style: { align: 'center' } }] });
		expect(page.nodes.db?.style.align).toBe('centre');
		expect(
			PageEditSchema.safeParse({ addShapes: [{ shape: 'aws.sqs', colour: 'red' }] }).success,
		).toBe(false);
	});

	it('takes the same colours as a chart can hold', () => {
		const tried = [
			...PaletteNames,
			'none',
			'#1a2B3c',
			'gray',
			'Red',
			'red ',
			'#fff',
			'#12345g',
			'',
		];
		for (const fill of tried) {
			const { success } = ShapeStyleInputSchema.safeParse({ fill });
			expect(success, fill).toBe(ColourSchema.safeParse(fill).success);
		}
		expect(ShapeStyleInputSchema.parse({ fill: null, stroke: 'red' })).toEqual({
			fill: null,
			stroke: 'red',
		});
	});

	it('moves what is inside a container along with it', () => {
		const { page } = edit(vpcPage(), { updateShapes: [{ id: 'vpc', x: 100, y: 50 }] });
		expect(page.nodes.api).toMatchObject({ x: 160, y: 150 });
		expect(page.nodes.db).toMatchObject({ x: 700, y: 100 });
	});

	it('forgets hand-set bends when a line is pointed elsewhere', () => {
		const page = vpcPage();
		const bent: Page = {
			...page,
			edges: { reads: { ...(page.edges.reads as ChartEdge), waypoints: [{ x: 1, y: 1 }] } },
		};
		expect(
			edit(bent, { updateLines: [{ id: 'reads', text: 'writes' }] }).page.edges.reads?.waypoints,
		).toHaveLength(1);
		expect(
			edit(bent, { updateLines: [{ id: 'reads', from: 'db', to: 'api' }] }).page.edges.reads
				?.waypoints,
		).toEqual([]);
	});
});

describe('sizing shapes to their text', () => {
	const columns = Array.from({ length: 12 }, (_, index) => `column_${index}: text`).join('\n');

	it('shows every row of a new table and of one that gains rows', () => {
		const { page } = edit(createPage(), {
			addShapes: [
				{ id: 'long', shape: 'general.table', text: `orders\n${columns}` },
				{ id: 'short', shape: 'general.table', text: 'users\nid: uuid' },
			],
		});
		const grown = edit(page, { updateShapes: [{ id: 'short', text: `users\n${columns}` }] }).page;
		expect(grown.nodes.short?.height).toBe(page.nodes.long?.height);
		expect(grown.nodes.short?.height).toBeGreaterThan(page.nodes.short?.height ?? 0);
	});

	it('shrinks a shape again when its label gets shorter, around the same middle', () => {
		const shape = { id: 'a', shape: 'general.process' };
		const { page } = edit(createPage(), { addShapes: [{ ...shape, text: 'Short', x: 0, y: 0 }] });
		const long = 'A label that needs a good many more words than fit in the usual box for a step';
		const longer = edit(page, { updateShapes: [{ id: 'a', text: long }] }).page;
		const before = page.nodes.a as ChartNode;
		const grown = longer.nodes.a as ChartNode;
		expect(grown.height).toBeGreaterThan(before.height);
		expect(grown.y + grown.height / 2).toBe(before.y + before.height / 2);
		const shorter = edit(longer, { updateShapes: [{ id: 'a', text: 'Short' }] }).page.nodes.a;
		expect(shorter).toMatchObject({ width: before.width, height: before.height });
		expect(shorter?.y).toBe(before.y);
	});

	it('leaves a shape as large as somebody made it when its label gets shorter', () => {
		const { page } = edit(createPage(), {
			addShapes: [{ id: 'a', shape: 'general.process', text: 'Longer', width: 300, height: 200 }],
		});
		const node = edit(page, { updateShapes: [{ id: 'a', text: 'Hi' }] }).page.nodes.a;
		expect(node).toMatchObject({ width: 300, height: 200 });
	});

	it('widens a new shape for a stray last word, unless it was given a place or a width', () => {
		const label = { shape: 'general.process', text: 'Which colour was it?' };
		const { page } = edit(createPage(), {
			addShapes: [
				{ id: 'free', ...label },
				{ id: 'placed', ...label, x: 0, y: 0 },
				{ id: 'sized', ...label, width: 140 },
			],
		});
		expect(page.nodes.free?.width).toBeGreaterThan(140);
		expect(page.nodes.placed?.width).toBe(140);
		expect(page.nodes.sized?.width).toBe(140);
	});

	it('keeps a size that was asked for', () => {
		const { page } = edit(createPage(), {
			addShapes: [{ id: 'a', shape: 'general.table', text: columns, width: 300, height: 90 }],
		});
		expect(page.nodes.a).toMatchObject({ width: 300, height: 90 });
	});
});

describe('resetting a line', () => {
	it('gives up bends, sides and label position, unless a new one comes with it', () => {
		const { page } = edit(createPage(), {
			addShapes: [
				{ id: 'a', shape: 'aws.lambda', x: 0, y: 0 },
				{ id: 'b', shape: 'aws.s3', x: 300, y: 0 },
			],
			addLines: [{ id: 'l', from: 'a', to: 'b', fromSide: 'top', labelPosition: 0.2 }],
		});
		const bent = patchEdges(page, ['l'], { waypoints: [{ x: 100, y: -80 }] });
		expect(edit(bent, { updateLines: [{ id: 'l', resetRoute: true }] }).page.edges.l).toMatchObject(
			{
				source: { nodeId: 'a', side: 'auto' },
				waypoints: [],
				labelPosition: null,
			},
		);
		const kept = edit(bent, {
			updateLines: [{ id: 'l', resetRoute: true, toSide: 'bottom', labelPosition: 0.7 }],
		}).page.edges.l;
		expect(kept).toMatchObject({ target: { side: 'bottom' }, labelPosition: 0.7 });
	});
});

describe('arranging', () => {
	const shapes = [
		{ id: 'a', shape: 'aws.lambda', x: 0, y: 0 },
		{ id: 'b', shape: 'aws.s3', x: 170, y: 35 },
		{ id: 'c', shape: 'aws.sqs', x: 600, y: 10 },
	];

	it('puts shapes in an even row, and works on ones added in the same request', () => {
		const { page } = edit(createPage(), {
			addShapes: shapes,
			arrange: [{ shapes: ['a', 'b', 'c'], align: 'top', distribute: 'horizontal' }],
		});
		expect(Object.values(page.nodes).map(({ x, y }) => [x, y])).toEqual([
			[0, 0],
			[300, 0],
			[600, 0],
		]);
	});

	it('names what cannot be arranged', () => {
		const { page } = edit(createPage(), { addShapes: shapes });
		expect(() => edit(page, { arrange: [{ shapes: ['a', 'zebra'], align: 'top' }] })).toThrow(
			expect.objectContaining({ problems: [expect.stringContaining('"zebra"')] }),
		);
	});
});

describe('placing shapes that have no position', () => {
	const added = Array.from({ length: 14 }, (_, index) => ({ id: `n${index}`, shape: 'aws.sqs' }));

	it('leaves everything already there where it is', () => {
		const before = vpcPage();
		const { page } = edit(before, { addShapes: added, addLines: [{ from: 'db', to: 'n0' }] });
		expect(page.nodes.db).toEqual(before.nodes.db);
		expect(page.nodes.api).toEqual(before.nodes.api);
	});

	it('never puts one on top of another', () => {
		const { page } = edit(vpcPage(), {
			addShapes: added,
			addLines: added.map(({ id }, index) => ({ from: index % 2 ? 'db' : 'api', to: id })),
		});
		const shapes = Object.values(page.nodes).filter((node) => node.id !== 'vpc');
		for (const [index, a] of shapes.entries()) {
			for (const b of shapes.slice(index + 1)) {
				expect(rectsOverlap(nodeOuterRect(a), nodeOuterRect(b)), `${a.id} and ${b.id}`).toBe(false);
			}
		}
	});

	it('grows a container that has no room, and those around it', () => {
		const nested = edit(createPage(), {
			addShapes: [
				{ id: 'region', shape: 'aws.region', x: 0, y: 0, width: 300, height: 300 },
				{ id: 'vpc', shape: 'aws.vpc', inside: 'region', x: 40, y: 60, width: 200, height: 200 },
			],
		}).page;
		const { page } = edit(nested, {
			addShapes: added.map((shape) => ({ ...shape, inside: 'vpc' })),
		});
		expect(checkPage(page)).toEqual([]);
		const { region, vpc } = page.nodes;
		expect(rectContainsRect(region as ChartNode, vpc as ChartNode)).toBe(true);
	});

	it('fits new containers around their new contents, however they are nested or ordered', () => {
		const { page } = edit(vpcPage(), {
			addShapes: [
				{ id: 'q', shape: 'aws.sqs', inside: 'subnet' },
				{ id: 'f', shape: 'aws.lambda', inside: 'subnet' },
				{ id: 'subnet', shape: 'aws.private-subnet', inside: 'vpc2' },
				{ id: 'vpc2', shape: 'aws.vpc' },
				{ id: 'alone', shape: 'aws.region' },
			],
			addLines: [{ from: 'db', to: 'q' }],
		});
		expect(checkPage(page)).toEqual([]);
	});

	it('fits a new container around contents that do have positions', () => {
		const { page } = edit(createPage(), {
			addShapes: [
				{ id: 'vpc', shape: 'aws.vpc' },
				{ id: 'a', shape: 'aws.lambda', inside: 'vpc', x: 1000, y: 1000 },
				{ id: 'b', shape: 'aws.sqs', inside: 'vpc', x: 1200, y: 1000 },
			],
		});
		expect(page.nodes.a).toMatchObject({ x: 1000, y: 1000 });
		expect(checkPage(page)).toEqual([]);
	});
});

describe('shapes with and without a position in one request', () => {
	const large = (): Page =>
		edit(createPage(), {
			addShapes: [{ id: 'vpc', shape: 'aws.vpc', x: 1000, y: 1000, width: 500, height: 400 }],
		}).page;

	it('does not stretch a container towards shapes that are still waiting', () => {
		const { page } = edit(large(), {
			addShapes: [
				{ id: 'a', shape: 'aws.lambda', inside: 'vpc' },
				{ id: 'b', shape: 'aws.sqs', inside: 'vpc' },
			],
		});
		expect(page.nodes.vpc).toEqual(large().nodes.vpc);
		expect(checkPage(page)).toEqual([]);
	});

	it('leaves a shape where it was put when an unrelated container is added', () => {
		const { page } = edit(large(), {
			addShapes: [
				{ id: 'subnet', shape: 'aws.private-subnet' },
				{ id: 'user', shape: 'general.person', x: 100, y: 100 },
			],
		});
		expect(page.nodes.user).toMatchObject({ x: 100, y: 100, parentId: null });
		expect(checkPage(page)).toEqual([]);
	});

	it('fits a new container around what has a place, then finds room in it for the rest', () => {
		const { page } = edit(large(), {
			addShapes: [
				{ id: 'waiting', shape: 'aws.sqs', inside: 'subnet' },
				{ id: 'placed', shape: 'aws.lambda', inside: 'subnet', x: 100, y: 100 },
				{ id: 'subnet', shape: 'aws.private-subnet' },
			],
		});
		expect(page.nodes.placed).toMatchObject({ x: 100, y: 100 });
		expect(checkPage(page)).toEqual([]);
	});

	it('keeps a place given to a new shape by a change in the same request', () => {
		const { page, unplaced } = edit(large(), {
			addShapes: [{ id: 'a', shape: 'aws.lambda' }],
			updateShapes: [{ id: 'a', x: -300, y: 40 }],
		});
		expect(page.nodes.a).toMatchObject({ x: -300, y: 40 });
		expect(unplaced).toEqual([]);
	});

	it('asks for both halves of a position', () => {
		expect(problemsOf(large(), { addShapes: [{ id: 'a', shape: 'aws.sqs', x: 5 }] })).toEqual([
			'"a" needs both x and y, or neither to have it placed for you.',
		]);
	});
});

describe('changing what a shape is', () => {
	it('gives it the usual size of its new kind and lets go of its contents', () => {
		const page = edit(vpcPage(), { updateShapes: [{ id: 'vpc', shape: 'aws.ec2' }] }).page;
		expect(page.nodes.vpc).toMatchObject({ width: 64, height: 64, x: 218, y: 118 });
		expect(page.nodes.api).toMatchObject({ parentId: null, x: 60, y: 100 });
	});

	it('uses a place and size given with it', () => {
		const change = { id: 'db', shape: 'aws.vpc', x: 700, y: 0, width: 300, height: 200 };
		const { id: _id, ...wanted } = change;
		expect(edit(vpcPage(), { updateShapes: [change] }).page.nodes.db).toMatchObject(wanted);
	});
});

describe('a full page', () => {
	it('says so instead of leaving out a line', () => {
		const page = vpcPage();
		const edges = Array.from({ length: Limits.edgesPerPage }, (_, at) =>
			createEdge({ id: `e${at}`, source: nodeEndpoint('api'), target: nodeEndpoint('db') }),
		);
		const full = { ...page, edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])) };
		expect(problemsOf(full, { addLines: [{ from: 'api', to: 'db' }] })).toEqual([
			'This page is full: it can hold 4000 lines.',
		]);
	});
});

describe('checkPage', () => {
	it('notices overlaps and shapes outside their container', () => {
		const { page } = edit(vpcPage(), {
			updateShapes: [
				{ id: 'db', x: 60, y: 100, inside: null },
				{ id: 'api', x: 480, y: 100, inside: 'vpc' },
			],
		});
		const problems = checkPage(page).join('\n');
		expect(problems).toContain('"api" sticks out of its container "vpc"');
		expect(problems).toContain('"db" covers "vpc"');
	});
});
