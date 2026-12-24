import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { importMermaid, openChart } from './charts.ts';

test('downloads a picture, and explains when there is none', async ({ page }) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	await openChart(page, chart.id);
	await page.getByRole('button', { name: 'Export' }).click();
	const dialog = page.getByRole('dialog', { name: 'Export' });

	const message = 'Too many pictures are being drawn at the moment.';
	await page.route('**/export?*', (route) =>
		route.fulfill({ status: 503, json: { error: { code: 'PICTURES_BUSY', message } } }),
	);
	await dialog.getByRole('button', { name: 'Download' }).click();
	await expect(page.getByText(message)).toBeVisible();
	await page.unroute('**/export?*');

	const [download] = await Promise.all([
		page.waitForEvent('download'),
		dialog.getByRole('button', { name: 'Download' }).click(),
	]);
	expect(download.suggestedFilename()).toBe(`${chart.title}.png`);
	const content = await readFile(await download.path());
	expect(content.subarray(1, 4).toString()).toBe('PNG');
	await expect(dialog).toBeHidden();
});
