import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { expect, type Page, test } from '@playwright/test';
import {
	canvas,
	centreOf,
	drag,
	getChart,
	importMermaid,
	openChart,
	sameOrigin,
	savedPage,
	savedShape,
	shape,
} from './charts.ts';

async function connectAgent(page: Page): Promise<Client> {
	const response = await page.request.post('/api/tokens', {
		headers: sameOrigin,
		data: { name: 'Test agent', scope: 'write' },
	});
	const { secret } = (await response.json()) as { secret: string };
	const client = new Client({ name: 'test-agent', version: '1.0.0' });
	const headers = { Authorization: `Bearer ${secret}` };
	await client.connect(
		new StreamableHTTPClientTransport(new URL('http://localhost:8789/mcp'), {
			requestInit: { headers },
		}),
	);
	return client;
}

test('two tabs see each other and end up the same', async ({ page, context }) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	const other = await context.newPage();
	await Promise.all([openChart(page, chart.id), openChart(other, chart.id)]);
	const web = (await savedShape(page, 'Web'))?.id as string;
	const api = (await savedShape(page, 'API'))?.id as string;

	const [webAt, apiAt] = [await centreOf(shape(page, web)), await centreOf(shape(other, api))];
	await Promise.all([
		drag(page, webAt, { x: webAt.x, y: webAt.y - 120 }),
		drag(other, apiAt, { x: apiAt.x, y: apiAt.y + 120 }),
	]);
	await expect
		.poll(async () => {
			const mine = [
				await shape(page, web).getAttribute('transform'),
				await shape(page, api).getAttribute('transform'),
			];
			const theirs = [
				await shape(other, web).getAttribute('transform'),
				await shape(other, api).getAttribute('transform'),
			];
			return JSON.stringify(mine) === JSON.stringify(theirs);
		})
		.toBe(true);
	const { nodes } = await savedPage(page);
	expect(nodes[web]?.y).toBeLessThan(chart.document.pages[0]?.nodes[web]?.y ?? 0);
	expect(nodes[api]?.y).toBeGreaterThan(chart.document.pages[0]?.nodes[api]?.y ?? 0);
});

test('an agent and the owner work on one chart, and undo only takes back your own work', async ({
	page,
}) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	await openChart(page, chart.id);
	const web = (await savedShape(page, 'Web'))?.id as string;
	const agent = await connectAgent(page);
	try {
		const from = await centreOf(shape(page, web));
		await drag(page, from, { x: from.x, y: from.y - 100 });
		await expect
			.poll(async () => (await savedPage(page)).nodes[web]?.y)
			.not.toBe(chart.document.pages[0]?.nodes[web]?.y);

		const result = await agent.callTool({
			name: 'edit_chart',
			arguments: {
				chartId: chart.id,
				addShapes: [{ id: 'store', shape: 'aws.s3', text: 'Uploads' }],
				addLines: [{ from: web, to: 'store', text: 'puts files' }],
			},
		});
		expect(result.isError).toBeFalsy();
		await expect(shape(page, 'store')).toBeVisible();

		await page.keyboard.press('Control+z');
		await expect
			.poll(async () => (await savedPage(page)).nodes[web]?.y)
			.toBe(chart.document.pages[0]?.nodes[web]?.y);
		expect((await savedPage(page)).nodes.store?.text).toBe('Uploads');
	} finally {
		await agent.close();
	}
});

test('keeps work that was drawn while the server could not be reached', async ({
	page,
	context,
}) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	await openChart(page, chart.id);
	const web = (await savedShape(page, 'Web'))?.id as string;
	await context.route('**/operations', (route) => route.abort());
	const from = await centreOf(shape(page, web));
	await drag(page, from, { x: from.x, y: from.y - 100 });
	await page.waitForTimeout(1_000);
	expect((await getChart(page.request, chart.id)).revision).toBe(chart.revision);
	await context.unroute('**/operations');
	await expect
		.poll(async () => (await savedPage(page)).nodes[web]?.y, { timeout: 20_000 })
		.toBeLessThan(chart.document.pages[0]?.nodes[web]?.y ?? 0);
	await expect(canvas(page)).toBeVisible();
});

test('carries on saving a chart that was left, and opens it again as it was', async ({ page }) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	await openChart(page, chart.id);
	const web = (await savedShape(page, 'Web'))?.id as string;
	await page.route('**/operations', (route) => route.abort());
	await shape(page, web).click();
	await page.keyboard.press('Delete');
	await page.getByRole('link', { name: 'All charts' }).click();
	await expect(page.getByText(/has changes that are not saved yet/)).toBeVisible();

	await page.goBack();
	await expect(canvas(page)).toBeVisible();
	await expect(shape(page, web)).toBeHidden();
	expect((await savedPage(page)).nodes[web]).toBeDefined();
	await page.unroute('**/operations');
	await expect
		.poll(async () => (await savedPage(page)).nodes[web], { timeout: 20_000 })
		.toBeUndefined();
	await page.keyboard.press('Control+z');
	await expect(shape(page, web)).toBeVisible();
});
