import type { Chart } from '@chart/contract';
import type { ChartNode } from '@chart/diagram';
import { type CDPSession, expect, type Page, test } from '@playwright/test';
import {
	canvas,
	centreOf,
	drag,
	expectSaved,
	importMermaid,
	openChart,
	sameOrigin,
	savedPage,
	savedShape,
	shape,
	startBlankChart,
} from './charts.ts';

type Placed = Pick<ChartNode, 'id' | 'shape' | 'x' | 'y' | 'width' | 'height' | 'text'> &
	Partial<ChartNode>;

/** Opens a chart with shapes exactly where a test needs them. */
async function openWith(page: Page, shapes: Placed[]): Promise<void> {
	const nodes = shapes.map(
		(placed, z): ChartNode => ({
			parentId: null,
			groupId: null,
			z,
			locked: false,
			notes: '',
			link: null,
			style: {},
			properties: {},
			...placed,
		}),
	);
	const response = await page.request.post('/api/charts', {
		headers: sameOrigin,
		data: {
			title: 'Placed by hand',
			document: {
				version: 1,
				pages: [
					{
						id: 'page',
						name: 'Page 1',
						nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
						edges: {},
					},
				],
			},
		},
	});
	expect(response.status()).toBe(201);
	await openChart(page, ((await response.json()) as Chart).id);
}

const icon = { width: 64, height: 64 };
/** A subnet whose database sits so low that the dot under it is outside, and a function below. */
const subnetAndFunction: Placed[] = [
	{ id: 'subnet', shape: 'aws.private-subnet', x: 0, y: 0, width: 280, height: 180, text: 'App' },
	{ id: 'db', shape: 'aws.rds', x: 50, y: 90, ...icon, text: 'RDS', parentId: 'subnet' },
	{ id: 'fn', shape: 'aws.lambda', x: 190, y: 300, ...icon, text: 'Lambda' },
];

test('draws a small AWS chart by hand', async ({ page }) => {
	await startBlankChart(page);
	const middle = await centreOf(canvas(page));

	await page
		.getByRole('searchbox', { name: 'Search shapes' })
		.or(page.getByPlaceholder('Search shapes'))
		.first()
		.fill('lambda');
	await drag(
		page,
		await centreOf(
			page
				.getByTitle('Lambda', { exact: true })
				.or(page.getByRole('button', { name: 'Lambda', exact: true }))
				.first(),
		),
		{ x: middle.x - 200, y: middle.y },
	);
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(1);

	await page.getByPlaceholder('Search shapes').fill('dynamo');
	await drag(
		page,
		await centreOf(page.getByRole('button', { name: 'DynamoDB', exact: true }).first()),
		{ x: middle.x + 200, y: middle.y },
	);
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(2);

	await page.keyboard.press('Escape');
	await canvas(page).click({ position: { x: 60, y: 60 } });
	await page.keyboard.press('l');
	await drag(page, { x: middle.x - 200, y: middle.y }, { x: middle.x + 200, y: middle.y });
	await expect(canvas(page).locator('[data-edge-id]')).toHaveCount(1);
	await expectSaved(page);

	const saved = await savedPage(page);
	expect(
		Object.values(saved.nodes)
			.map((node) => node.shape)
			.sort(),
	).toEqual(['aws.dynamodb', 'aws.lambda']);
	const [line] = Object.values(saved.edges);
	expect(line?.source.type).toBe('node');
	expect(line?.target.type).toBe('node');
});

test('moves, types, undoes and redoes', async ({ page }) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	await openChart(page, chart.id);
	const before = await savedShape(page, 'Web');
	const web = shape(page, before?.id as string);

	const from = await centreOf(web);
	await drag(page, from, { x: from.x, y: from.y + 150 });
	await expect
		.poll(async () => (await savedShape(page, 'Web'))?.y)
		.toBeGreaterThan((before?.y ?? 0) + 50);

	await web.dblclick();
	await page.getByTestId('text-editor').fill('Website');
	await page.keyboard.press('Escape');
	await expect.poll(() => savedShape(page, 'Website')).toBeTruthy();

	await page.keyboard.press('Control+z');
	await page.keyboard.press('Control+z');
	await expect.poll(async () => (await savedShape(page, 'Web'))?.y).toBe(before?.y);
	await page.keyboard.press('Control+Shift+z');
	await page.keyboard.press('Control+y');
	await expect.poll(() => savedShape(page, 'Website')).toBeTruthy();
});

test('copies, deletes and pastes', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	await openChart(page, chart.id);
	await canvas(page).click({ position: { x: 40, y: 40 } });
	await page.keyboard.press('Control+a');
	await page.keyboard.press('Control+c');
	await page.keyboard.press('Delete');
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(0);
	await page.keyboard.press('Control+v');
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(2);
	await expect(canvas(page).locator('[data-edge-id]')).toHaveCount(1);
	await page.keyboard.press('Control+v');
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(4);
	await expect.poll(async () => Object.keys((await savedPage(page)).nodes).length).toBe(4);
});

test('adds, names and switches pages', async ({ page }) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	await openChart(page, chart.id);
	await page.getByRole('button', { name: 'Add a page' }).click();
	await expect(page.getByRole('tab')).toHaveCount(2);
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(0);
	await page.getByRole('tab').first().click();
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(2);
});

test('tidies up a page and undoes it in one step', async ({ page }) => {
	const chart = await importMermaid(
		page.request,
		'flowchart LR\n  a[Web] --> b[API]\n  b --> c[(Store)]\n  a --> c',
	);
	await openChart(page, chart.id);
	const before = await savedPage(page);
	await page.getByRole('button', { name: 'Tidy up' }).click();
	const panel = page.getByRole('dialog', { name: 'Tidy up' });
	await panel.getByRole('radio', { name: 'Top to bottom' }).click();
	await panel.getByRole('button', { name: 'Tidy up this page' }).click();
	await expect.poll(async () => (await savedPage(page)).nodes).not.toEqual(before.nodes);
	await canvas(page).click({ position: { x: 20, y: 20 } });
	await page.keyboard.press('Control+z');
	await expect.poll(async () => (await savedPage(page)).nodes).toEqual(before.nodes);
});

test('joins a new shape by dropping a line on empty canvas', async ({ page }) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	await openChart(page, chart.id);
	const api = shape(page, (await savedShape(page, 'API'))?.id as string);
	const from = await centreOf(api);
	await page.mouse.move(from.x, from.y);
	const point = page.locator('[data-connection-point="bottom"]');
	await expect(point).toBeVisible();
	await drag(page, await centreOf(point), { x: from.x, y: from.y + 220 });
	await page.keyboard.type('sqs');
	await expect(page.getByRole('option').first()).toContainText('SQS');
	await page.keyboard.press('Enter');
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(3);

	await page.keyboard.type('Orders');
	await page.keyboard.press('Escape');
	await expect.poll(async () => (await savedShape(page, 'Orders'))?.shape).toBe('aws.sqs');
	const { nodes, edges } = await savedPage(page);
	const added = Object.values(edges).find(
		({ target }) => target.type === 'node' && nodes[target.nodeId]?.text === 'Orders',
	);
	expect(added?.source).toMatchObject({ type: 'node', side: 'bottom' });
});

test('joins lines that are drawn from the same dot, and undoes that in one go', async ({
	page,
}) => {
	const size = { width: 140, height: 70 };
	await openWith(page, [
		{ id: 'q', shape: 'general.decision', x: 0, y: 100, width: 140, height: 100, text: 'Paid?' },
		{ id: 'yes', shape: 'general.process', x: 300, y: 0, ...size, text: 'Pack' },
		{ id: 'no', shape: 'general.process', x: 300, y: 230, ...size, text: 'Cancel' },
	]);
	const drawTo = async (id: string): Promise<void> => {
		await canvas(page).click({ position: { x: 20, y: 20 } });
		const question = await centreOf(shape(page, 'q'));
		await page.mouse.move(question.x, question.y);
		const dot = page.locator('[data-connection-point="right"]');
		await expect(dot).toBeVisible();
		await drag(page, await centreOf(dot), await centreOf(shape(page, id)));
	};
	const starts = async (): Promise<unknown[]> =>
		Object.values((await savedPage(page)).edges).map(({ source }) => source);
	const spread = { type: 'node', nodeId: 'q', side: 'right', offset: null };
	const joined = { ...spread, offset: 0.5 };

	await drawTo('yes');
	await expect.poll(starts).toEqual([spread]);
	await drawTo('no');
	await expect.poll(starts).toEqual([joined, joined]);
	await page.keyboard.press('Control+z');
	await expect.poll(starts).toEqual([spread]);
});

test('drops shapes into a container, which then takes them along', async ({ page }) => {
	const chart = await importMermaid(
		page.request,
		'flowchart LR\n  subgraph g [Backend]\n    b[API]\n  end\n  a[Web] --> b',
	);
	await openChart(page, chart.id);
	const group = await savedShape(page, 'Backend');
	const web = await savedShape(page, 'Web');
	const api = await savedShape(page, 'API');
	expect(web?.parentId).toBeNull();
	await drag(
		page,
		await centreOf(shape(page, web?.id as string)),
		await centreOf(shape(page, api?.id as string)),
	);
	await expect.poll(async () => (await savedShape(page, 'Web'))?.parentId).toBe(group?.id);

	const inside = await savedShape(page, 'Web');
	const frame = await shape(page, group?.id as string).boundingBox();
	const border = { x: (frame?.x ?? 0) + 2, y: (frame?.y ?? 0) + (frame?.height ?? 0) - 12 };
	await drag(page, border, { x: border.x, y: border.y + 120 });
	await expect.poll(async () => (await savedShape(page, 'Backend'))?.y).not.toBe(group?.y);
	const [movedGroup, movedWeb] = [await savedShape(page, 'Backend'), await savedShape(page, 'Web')];
	expect((movedWeb?.y ?? 0) - (inside?.y ?? 0)).toBe((movedGroup?.y ?? 0) - (group?.y ?? 0));
});

test('resizes, nudges and cancels a drag', async ({ page }) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	await openChart(page, chart.id);
	const before = await savedShape(page, 'Web');
	const web = shape(page, before?.id as string);
	const middle = await centreOf(web);
	await page.mouse.click(middle.x, middle.y);

	await page.mouse.down();
	await page.mouse.move(middle.x + 60, middle.y + 90, { steps: 5 });
	await page.keyboard.press('Escape');
	await page.mouse.up();
	for (let press = 0; press < 4; press++) await page.keyboard.press('ArrowRight');
	await expect.poll(async () => (await savedShape(page, 'Web'))?.x).toBe((before?.x ?? 0) + 4);
	expect((await savedShape(page, 'Web'))?.y).toBe(before?.y);
	await page.keyboard.press('Control+z');
	await expect.poll(async () => (await savedShape(page, 'Web'))?.x).toBe(before?.x);

	const corner = await centreOf(page.locator('[data-handle="se"]'));
	await drag(page, corner, { x: corner.x + 80, y: corner.y + 60 });
	await expect
		.poll(async () => (await savedShape(page, 'Web'))?.width)
		.toBeGreaterThan((before?.width ?? 0) + 40);
	const resized = await savedShape(page, 'Web');
	expect([resized?.x, resized?.y]).toEqual([before?.x, before?.y]);
});

test('reads shapes out as Tab moves through them', async ({ page }) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	await openChart(page, chart.id);
	await canvas(page).focus();
	await page.keyboard.press('Tab');
	await expect(canvas(page).locator('[aria-live]')).toHaveText(/^Web, .+, 1 of 2$/);
	await page.keyboard.press('Tab');
	await expect(canvas(page).locator('[aria-live]')).toHaveText(/^API, .+, 2 of 2$/);
});

test('starts a line from a dot beyond the border of a container, then types on it', async ({
	page,
}) => {
	await openWith(page, subnetAndFunction);
	const db = await centreOf(shape(page, 'db'));
	await page.mouse.move(db.x, db.y);
	const dot = await centreOf(page.locator('[data-connection-point="bottom"]'));
	await page.mouse.move(dot.x, dot.y, { steps: 15 });
	await drag(page, dot, await centreOf(shape(page, 'fn')));
	await expect(canvas(page).locator('[data-edge-id]')).toHaveCount(1);
	await page.keyboard.type('Very long reads');
	await page.keyboard.press('Enter');
	await expect
		.poll(async () => Object.values((await savedPage(page)).edges))
		.toMatchObject([
			{
				source: { nodeId: 'db', side: 'bottom' },
				target: { nodeId: 'fn' },
				text: 'Very long reads',
			},
		]);
	expect((await savedPage(page)).nodes.subnet).toMatchObject({ x: 0, y: 0 });
});

test('selects inside a container, and moves it once it is selected', async ({ page }) => {
	await openWith(page, subnetAndFunction);
	const db = await centreOf(shape(page, 'db'));
	const inside = { x: db.x + 130, y: db.y };
	await drag(page, inside, { x: db.x - 10, y: db.y - 10 });
	await expect(page.getByRole('complementary').filter({ hasText: 'RDS' })).toBeVisible();
	await page.keyboard.press('Escape');

	await page.mouse.click(inside.x, inside.y);
	await drag(page, inside, { x: inside.x, y: inside.y - 100 });
	await expect.poll(async () => (await savedPage(page)).nodes.subnet?.y).toBe(-100);
	const { nodes } = await savedPage(page);
	expect([nodes.subnet?.x, nodes.db?.y, nodes.fn?.y]).toEqual([0, -10, 300]);
});

test('adds shapes one after another from the keyboard, side by side', async ({ page }) => {
	await startBlankChart(page);
	await canvas(page).focus();
	for (const [index, name] of ['lambda', 'sqs', 'dynamodb', 'rds'].entries()) {
		await page.keyboard.press('/');
		await expect(page.getByPlaceholder('Search shapes')).toBeFocused();
		await page.keyboard.press('Control+a');
		await page.keyboard.type(name);
		await expect(page.getByRole('button', { name: 'Lambda', exact: true })).toHaveCount(
			name === 'lambda' ? 1 : 0,
		);
		await page.keyboard.press('Enter');
		await expect(canvas(page).locator('[data-node-id]')).toHaveCount(index + 1);
	}
	await expect.poll(async () => Object.keys((await savedPage(page)).nodes)).toHaveLength(4);
	const nodes = Object.values((await savedPage(page)).nodes);
	expect(nodes.map((node) => node.text)).not.toContain('/');
	for (const node of nodes) {
		const near = nodes.filter(
			({ id, x, y }) => id !== node.id && Math.abs(x - node.x) < 64 && Math.abs(y - node.y) < 84,
		);
		expect(near).toEqual([]);
	}
});

test('joins shapes and copies a style from the keyboard', async ({ page }) => {
	await openWith(page, subnetAndFunction);
	await shape(page, 'fn').click();
	await page.keyboard.press('Control+b');
	await page.keyboard.press('Control+Alt+c');
	await shape(page, 'db').click();
	await page.keyboard.press('Control+Alt+v');
	await expect.poll(async () => (await savedPage(page)).nodes.db?.style).toEqual({ bold: true });

	await shape(page, 'fn').click({ modifiers: ['Shift'] });
	await page.keyboard.press('Shift+L');
	await expect
		.poll(async () => Object.values((await savedPage(page)).edges))
		.toMatchObject([{ source: { nodeId: 'db' }, target: { nodeId: 'fn' } }]);
});

test('finishes the title of a container with Enter, and drops blank lines at the end', async ({
	page,
}) => {
	await openWith(page, subnetAndFunction);
	const db = await centreOf(shape(page, 'db'));
	const editor = page.getByTestId('text-editor');
	await page.mouse.click(db.x + 130, db.y);
	await page.keyboard.type('Data');
	await page.keyboard.press('Enter');
	await expect(editor).toHaveCount(0);
	await expect.poll(async () => (await savedPage(page)).nodes.subnet?.text).toBe('Data');

	await shape(page, 'db').dblclick();
	await editor.fill('Orders\nprimary\n\n');
	await page.keyboard.press('Escape');
	await expect.poll(async () => (await savedPage(page)).nodes.db?.text).toBe('Orders\nprimary');
});

test('brings the chart back into view when tidying up is undone', async ({ page }) => {
	const steps = Array.from({ length: 11 }, (_, index) => `s${index}[Step ${index}]`);
	const chart = await importMermaid(page.request, `flowchart LR\n  ${steps.join(' --> ')}`);
	await openChart(page, chart.id);
	const before = await savedPage(page);
	const first = shape(page, (await savedShape(page, 'Step 0'))?.id as string);
	const last = shape(page, (await savedShape(page, 'Step 10'))?.id as string);
	await page.getByRole('button', { name: 'Tidy up' }).click();
	const panel = page.getByRole('dialog', { name: 'Tidy up' });
	await panel.getByRole('radio', { name: 'Top to bottom' }).click();
	await panel.getByRole('button', { name: 'Tidy up this page' }).click();
	await expect.poll(async () => (await savedPage(page)).nodes).not.toEqual(before.nodes);
	await canvas(page).click({ position: { x: 20, y: 20 } });
	await page.keyboard.press('Control+z');
	await expect.poll(async () => (await savedPage(page)).nodes).toEqual(before.nodes);
	const frame = await canvas(page).boundingBox();
	const isInside = async (): Promise<boolean> => {
		const boxes = [await first.boundingBox(), await last.boundingBox()];
		return boxes.every(
			(box) => box && frame && box.x >= frame.x && box.x + box.width <= frame.x + frame.width,
		);
	};
	await expect.poll(isInside).toBe(true);
});

test.describe('with a finger', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

	async function swipe(
		touch: CDPSession,
		from: { x: number; y: number },
		by: { x: number; y: number },
	): Promise<void> {
		const at = (part: number) => [{ x: from.x + by.x * part, y: from.y + by.y * part }];
		await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
		for (const part of [0.25, 0.5, 0.75, 1]) {
			await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(part) });
		}
		await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	}

	test('swiping moves the view, and only what was tapped first', async ({ page }) => {
		const chart = await importMermaid(
			page.request,
			'flowchart LR\n  a[Web] --> b[API] --> c[(Store)] --> d[Queue] --> e[Worker] --> f[Mail]',
		);
		await openChart(page, chart.id);
		const before = await savedPage(page);
		const touch = await page.context().newCDPSession(page);
		const apiBefore = await savedShape(page, 'API');
		const api = shape(page, apiBefore?.id as string);
		const fitted = await canvas(page).locator('[data-node-id]').last().boundingBox();
		expect((fitted?.x ?? 0) + (fitted?.width ?? 0)).toBeGreaterThan(355);

		for (const [index, { id }] of Object.values(before.nodes).entries()) {
			const on = await centreOf(shape(page, id));
			await swipe(touch, on, { x: 0, y: index % 2 ? -60 : 60 });
			await swipe(touch, { x: on.x + 14, y: on.y }, { x: 0, y: index % 2 ? 60 : -60 });
		}
		const start = await centreOf(api);
		await swipe(touch, start, { x: 0, y: 80 });
		await expect.poll(async () => (await centreOf(api)).y).toBeCloseTo(start.y + 80, 0);

		const now = await centreOf(api);
		await page.touchscreen.tap(now.x, now.y);
		await expect(page.locator('[data-connection-point="top"]')).toBeVisible();
		await swipe(touch, now, { x: 0, y: 60 });
		await expect
			.poll(async () => (await savedShape(page, 'API'))?.y)
			.toBeGreaterThan((apiBefore?.y ?? 0) + 60);
		const after = await savedPage(page);
		const others = Object.values(after.nodes).filter((node) => node.text !== 'API');
		expect(others).toEqual(Object.values(before.nodes).filter((node) => node.text !== 'API'));
		expect(after.edges).toEqual(before.edges);
	});
});
