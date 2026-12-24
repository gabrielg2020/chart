import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { canvas, importMermaid, openChart, savedPage, savedShape, shape } from './charts.ts';

const twoShapes = 'flowchart LR\n  a[Web] --> b[API]';

test('a shared link shows the chart to anyone, without a way to change it, until it is stopped', async ({
	page,
	browser,
}) => {
	const chart = await importMermaid(page.request, twoShapes);
	await openChart(page, chart.id);
	await page.getByRole('button', { name: 'Share' }).click();
	const dialog = page.getByRole('dialog', { name: 'Share' });
	await dialog.getByText('Anyone with the link can view').click();
	const link = await dialog.getByRole('code').innerText();
	expect(link).toContain('/shared/');

	const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	try {
		const theirs = await stranger.newPage();
		await theirs.goto(link);
		await expect(canvas(theirs).locator('[data-node-id]')).toHaveCount(2);
		await expect(theirs.getByPlaceholder('Search shapes')).toHaveCount(0);
		await expect(theirs.getByRole('button', { name: 'Tidy up' })).toHaveCount(0);
		await canvas(theirs).click({ position: { x: 30, y: 30 } });
		await theirs.keyboard.press('Control+a');
		await theirs.keyboard.press('Delete');
		await expect(canvas(theirs).locator('[data-node-id]')).toHaveCount(2);
		expect((await stranger.request.get(`/api/charts/${chart.id}`)).status()).toBe(401);
		expect((await stranger.request.get('/api/charts')).status()).toBe(401);
		await theirs.goto(`/charts/${chart.id}`);
		await expect(theirs).toHaveURL(/\/sign-in/);

		await dialog.getByText('Anyone with the link can view').click();
		await expect(dialog.getByRole('code')).toHaveCount(0);
		await theirs.goto(link);
		await expect(theirs.getByText(/does not work|not found/i).first()).toBeVisible();
	} finally {
		await stranger.close();
	}
});

for (const [format, start] of [
	['PNG', '\u0089PNG'],
	['SVG', '<svg'],
	['Mermaid', 'flowchart'],
	['JSON', '{'],
] as const) {
	test(`saves a chart as ${format}`, async ({ page }) => {
		const chart = await importMermaid(page.request, twoShapes);
		await openChart(page, chart.id);
		await page.getByRole('button', { name: 'Export' }).click();
		const dialog = page.getByRole('dialog', { name: 'Export' });
		await dialog.getByRole('radio', { name: format }).click();
		const download = page.waitForEvent('download');
		await dialog
			.getByRole('button', { name: /download|save/i })
			.or(dialog.getByRole('link', { name: /download|save/i }))
			.first()
			.click();
		const content = await readFile(await (await download).path());
		expect(content.toString('latin1').trimStart().startsWith(start)).toBe(true);
	});
}

test('goes back to a saved version, and undoes that', async ({ page }) => {
	const chart = await importMermaid(page.request, twoShapes);
	await openChart(page, chart.id);
	await page.getByRole('button', { name: 'Version history' }).click();
	await page.getByLabel('Name for a new version').fill('Before the clear-out');
	await page.getByRole('button', { name: /save/i }).last().click();
	await expect(
		page.getByRole('list', { name: 'Versions' }).getByText('Before the clear-out'),
	).toBeVisible();
	await page
		.getByRole('dialog', { name: 'Version history' })
		.getByRole('button', { name: 'Close' })
		.click();

	const web = (await savedShape(page, 'Web'))?.id as string;
	await shape(page, web).click();
	await page.keyboard.press('Delete');
	await expect.poll(async () => Object.keys((await savedPage(page)).nodes).length).toBe(1);

	await page.getByRole('button', { name: 'Version history' }).click();
	await page.getByRole('list', { name: 'Versions' }).getByText('Before the clear-out').click();
	await page
		.getByRole('button', { name: /restore/i })
		.first()
		.click();
	await expect.poll(async () => Object.keys((await savedPage(page)).nodes).length).toBe(2);
});
