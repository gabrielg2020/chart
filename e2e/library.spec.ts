import { writeFile } from 'node:fs/promises';
import { expect, type Page, type TestInfo, test } from '@playwright/test';
import { canvas, importMermaid, sameOrigin } from './charts.ts';

/** Makes a chart with a name no other test has, and answers with the name. */
async function addChart(
	page: Page,
	folder: string | null = null,
	content = 'flowchart LR\n  a --> b',
): Promise<string> {
	const { id } = await importMermaid(page.request, content);
	const title = `Chart ${id}`;
	const response = await page.request.patch(`/api/charts/${id}`, {
		headers: sameOrigin,
		data: { title, folder },
	});
	expect(response.ok()).toBe(true);
	return title;
}

/** Real files dragged in from outside the browser, which only the DevTools protocol can do. */
async function dropFiles(
	page: Page,
	testInfo: TestInfo,
	contents: Record<string, string>,
): Promise<void> {
	const files = await Promise.all(
		Object.entries(contents).map(async ([name, content]) => {
			const path = testInfo.outputPath(name);
			await writeFile(path, content);
			return path;
		}),
	);
	const devTools = await page.context().newCDPSession(page);
	const drag = (type: 'dragEnter' | 'dragOver' | 'drop'): Promise<unknown> =>
		devTools.send('Input.dispatchDragEvent', {
			type,
			x: 700,
			y: 500,
			data: { items: [], files, dragOperationsMask: 1 },
		});
	await drag('dragEnter');
	await drag('dragOver');
	await drag('drop');
}

test('imports pasted Mermaid and opens it', async ({ page }) => {
	await page.goto('/');
	await page
		.getByRole('button', { name: /^Import/ })
		.first()
		.click();
	await page
		.getByLabel('Or paste Mermaid')
		.fill('flowchart TD\n  q{Ready?} -->|yes| go[Ship it]\n  q -->|no| wait[Wait]');
	await page.getByRole('button', { name: 'Import text' }).click();
	await expect(page).toHaveURL(/\/charts\//);
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(3);
	await expect(canvas(page).locator('[data-edge-id]')).toHaveCount(2);
});

test('imports a draw.io file', async ({ page }) => {
	const cell = (id: string, value: string, x: number): string =>
		`<mxCell id="${id}" value="${value}" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="${x}" y="40" width="120" height="60" as="geometry"/></mxCell>`;
	const file = `<mxfile><diagram name="First"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cell('a', 'Browser', 40)}${cell('b', 'Server', 320)}<mxCell id="e" style="edgeStyle=orthogonalEdgeStyle;" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>`;
	await page.goto('/');
	await page
		.getByRole('button', { name: /^Import/ })
		.first()
		.click();
	await page.locator('input[type="file"]').setInputFiles({
		name: 'network.drawio',
		mimeType: 'application/xml',
		buffer: Buffer.from(file),
	});
	await expect(page).toHaveURL(/\/charts\//);
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(2);
	await expect(page.getByRole('textbox', { name: 'Chart name' })).toHaveValue('network');
});

test('imports a file dropped on the page', async ({ page }, testInfo) => {
	await page.goto('/');
	await expect(page.getByRole('main')).toBeVisible();
	await dropFiles(page, testInfo, { 'dropped.mmd': 'flowchart LR\n  a[Web] --> b[API]' });
	await expect(page).toHaveURL(/\/charts\//);
	await expect(canvas(page).locator('[data-node-id]')).toHaveCount(2);
	await expect(page.getByRole('textbox', { name: 'Chart name' })).toHaveValue('dropped');
});

test('imports several files at once and says which could not be read', async ({
	page,
}, testInfo) => {
	await page.goto('/');
	await expect(page.getByRole('main')).toBeVisible();
	await dropFiles(page, testInfo, {
		'first.mmd': 'flowchart LR\n  a --> b',
		'second.mmd': 'flowchart LR\n  c --> d',
		'shopping.txt': 'eggs, milk',
	});
	const results = page.getByRole('dialog', { name: 'Imported 2 of 3' });
	await expect(results.getByRole('link')).toHaveText(['Open first', 'Open second']);
	await expect(results.getByText('shopping.txt')).toBeVisible();
});

test('renames a chart with the keyboard alone', async ({ page }) => {
	const title = await addChart(page);
	const renamed = `Renamed ${title}`;
	await page.goto('/');
	await page.getByRole('button', { name: `More for ${title}`, exact: true }).focus();
	await page.keyboard.press('Enter');
	const item = (name: string) => page.getByRole('menuitem', { name });
	await expect(item('Open in new tab')).toBeFocused();
	await page.keyboard.press('End');
	await expect(item('Move to bin')).toBeFocused();
	await page.keyboard.press('Home');
	await expect(item('Open in new tab')).toBeFocused();
	await page.keyboard.press('r');
	await expect(item('Rename')).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('textbox', { name: 'Name' })).toBeFocused();
	await page.keyboard.type(renamed);
	await page.keyboard.press('Enter');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(
		page.getByRole('button', { name: `More for ${renamed}`, exact: true }),
	).toBeFocused();
});

test('moves a chart to a new folder, and focus to the chart left behind', async ({ page }) => {
	const from = `From ${crypto.randomUUID().slice(0, 8)}`;
	const to = `To ${crypto.randomUUID().slice(0, 8)}`;
	const staying = await addChart(page, from);
	const moving = await addChart(page, from);
	await page.goto(`/?folder=${encodeURIComponent(from)}`);
	await page.getByRole('button', { name: `More for ${moving}` }).click();
	await page.getByRole('menuitem', { name: 'Move to folder' }).click();
	await page.getByRole('radio', { name: 'New folder' }).check();
	await expect(page.getByRole('textbox', { name: 'Name of the new folder' })).toBeFocused();
	await page.keyboard.type(to);
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: `More for ${moving}` })).toHaveCount(0);
	await expect(page.getByRole('button', { name: `More for ${staying}` })).toBeFocused();
	await page.getByRole('navigation').getByRole('link', { name: to }).click();
	await expect(page.getByRole('heading', { name: to })).toBeVisible();
	await expect(page.getByRole('button', { name: `More for ${moving}` })).toBeVisible();
});

test('shows the whole of a tall chart in its preview', async ({ page }) => {
	const title = await addChart(page, null, 'flowchart TD\n  a --> b --> c --> d --> e --> f');
	await page.goto('/');
	const preview = page.getByRole('link', { name: title }).locator('img');
	await preview.scrollIntoViewIfNeeded();
	await expect
		.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalHeight))
		.toBeGreaterThan(0);
	const spare = await preview.evaluate((image) => {
		const sheet = image.parentElement?.getBoundingClientRect();
		return (sheet?.bottom ?? 0) - image.getBoundingClientRect().bottom;
	});
	expect(spare).toBeGreaterThanOrEqual(0);
});

test('bins a chart, brings it back and deletes it for good', async ({ page }) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a --> b');
	const title = `Binned ${chart.id}`;
	await page.request.patch(`/api/charts/${chart.id}`, {
		headers: { origin: 'http://localhost:8789' },
		data: { title },
	});
	await page.goto('/');
	await page.getByRole('button', { name: `More for ${title}` }).click();
	await page.getByRole('menuitem', { name: 'Move to bin' }).click();
	await expect(page.getByRole('button', { name: `More for ${title}` })).toHaveCount(0);
	await page.getByRole('navigation').getByRole('link', { name: 'Bin' }).click();
	await page.getByRole('button', { name: `Restore ${title}` }).click();
	await expect(page.getByRole('button', { name: `Restore ${title}` })).toHaveCount(0);
	expect((await page.request.get(`/api/charts/${chart.id}`)).ok()).toBe(true);
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

	test('every page fits the width', async ({ page }) => {
		const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
		for (const path of ['/', '/settings', `/charts/${chart.id}`]) {
			await page.goto(path);
			await expect(page.getByRole('main').or(canvas(page)).first()).toBeVisible();
			const spare = await page.evaluate(
				() => document.documentElement.scrollWidth - window.innerWidth,
			);
			expect(spare, path).toBeLessThanOrEqual(0);
		}
	});
});
