import type { Page } from '@chart/diagram';
import { arrangeInRows, arrangePage, type LayoutPageOptions } from './arrangePage.ts';

export interface LayoutJob {
	page: Page;
	options: LayoutPageOptions;
	way: 'along lines' | 'in rows';
}

/** Without a page when the one that was sent needed no change. */
export type LayoutAnswer = { ok: true; page: Page | null } | { ok: false; message: string };

export async function answerJob({ page, options, way }: LayoutJob): Promise<LayoutAnswer> {
	try {
		const arrange = way === 'in rows' ? arrangeInRows : arrangePage;
		const arranged = await arrange(page, options);
		return { ok: true, page: arranged === page ? null : arranged };
	} catch (error) {
		return { ok: false, message: error instanceof Error ? error.message : String(error) };
	}
}
