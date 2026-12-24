import type { Page } from '@chart/diagram';
import type { LayoutPageOptions } from './layout/arrangePage.ts';
import { LayoutTimeoutError } from './layout/errors.ts';
import { LayoutWorker } from './layout/LayoutWorker.ts';

export type { LayoutPageOptions } from './layout/arrangePage.ts';
export { LayoutError, LayoutTimeoutError } from './layout/errors.ts';

const worker = new LayoutWorker();

/** Arranges a whole page along the flow of its lines, on another thread. */
export function layoutPage(page: Page, options: LayoutPageOptions): Promise<Page> {
	return worker.arrange({ page, options, way: 'along lines' });
}

/**
 * Arranges a page whose shapes have never been placed. One that takes too long to arrange along its
 * lines gets its shapes in rows instead, and `warning` says so.
 */
export async function layoutNewPage(
	page: Page,
	options: LayoutPageOptions,
): Promise<{ page: Page; warning: string | null }> {
	try {
		return { page: await layoutPage(page, options), warning: null };
	} catch (error) {
		if (!(error instanceof LayoutTimeoutError)) throw error;
		return {
			page: await worker.arrange({ page, options, way: 'in rows' }),
			warning: 'This diagram is too large to arrange along its lines, so its shapes are in rows.',
		};
	}
}
