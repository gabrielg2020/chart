import type { Chart, ImportResponse } from '@chart/contract';
import type { ChartNode, Page as ChartPage } from '@chart/diagram';
import { type APIRequestContext, expect, type Locator, type Page } from '@playwright/test';

/** The server refuses changes that do not come from its own pages. */
export const sameOrigin = { origin: 'http://localhost:8789' };

export async function importMermaid(request: APIRequestContext, content: string): Promise<Chart> {
	const response = await request.post('/api/import', {
		headers: sameOrigin,
		data: { format: 'mermaid', content },
	});
	expect(response.status()).toBe(201);
	const { chart } = (await response.json()) as ImportResponse;
	return getChart(request, chart.id);
}

export async function getChart(request: APIRequestContext, id: string): Promise<Chart> {
	const response = await request.get(`/api/charts/${id}`);
	expect(response.ok()).toBe(true);
	return (await response.json()) as Chart;
}

export async function savedPage(page: Page, index = 0): Promise<ChartPage> {
	const id = new URL(page.url()).pathname.split('/')[2] as string;
	const { document } = await getChart(page.request, id);
	return document.pages[index] as ChartPage;
}

export async function savedShape(page: Page, text: string): Promise<ChartNode | undefined> {
	return Object.values((await savedPage(page)).nodes).find((node) => node.text === text);
}

export async function openChart(page: Page, id: string): Promise<void> {
	await page.goto(`/charts/${id}`);
	await expect(canvas(page)).toBeVisible();
}

export async function startBlankChart(page: Page): Promise<void> {
	const response = await page.request.post('/api/charts', {
		headers: sameOrigin,
		data: { title: `Test ${crypto.randomUUID().slice(0, 8)}` },
	});
	expect(response.status()).toBe(201);
	await openChart(page, ((await response.json()) as Chart).id);
}

export function canvas(page: Page): Locator {
	return page.getByTestId('canvas');
}

export function shape(page: Page, id: string): Locator {
	return page.locator(`[data-node-id="${id}"]`);
}

export async function centreOf(element: Locator): Promise<{ x: number; y: number }> {
	const box = await element.boundingBox();
	if (!box) throw new Error('That element is not on the screen');
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export async function drag(
	page: Page,
	from: { x: number; y: number },
	to: { x: number; y: number },
): Promise<void> {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
	await page.mouse.move(to.x, to.y, { steps: 5 });
	await page.mouse.up();
}

export async function expectSaved(page: Page): Promise<void> {
	await expect(page.getByRole('status').filter({ hasText: /^Saved/ })).toBeVisible();
}
