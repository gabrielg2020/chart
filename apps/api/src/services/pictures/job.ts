import { ConversionError, type Page, toMermaid } from '@chart/diagram';
import { type AssetPaths, type RenderChartOptions, renderChart } from '../render.ts';

/** Something to draw. The page is JSON, which is quicker to hand to another thread than an object. */
export type PictureJob =
	| { kind: 'picture'; page: string; options: RenderChartOptions }
	| { kind: 'mermaid'; page: string };

export type JobAnswer =
	| { ok: true; body: Uint8Array<ArrayBuffer> }
	/** `refusal` is set when the page itself is the problem, in words for whoever asked. */
	| { ok: false; message: string; refusal: { code: string; userMessage: string } | null };

async function draw(job: PictureJob, assets: AssetPaths): Promise<Uint8Array<ArrayBuffer>> {
	const page = JSON.parse(job.page) as Page;
	const body =
		job.kind === 'mermaid' ? toMermaid(page) : (await renderChart(page, job.options, assets)).body;
	// Memory that belongs to the drawing library cannot be handed to another thread, so copy it.
	return typeof body === 'string' ? new TextEncoder().encode(body) : new Uint8Array(body);
}

export async function answerJob(job: PictureJob, assets: AssetPaths): Promise<JobAnswer> {
	try {
		return { ok: true, body: await draw(job, assets) };
	} catch (error) {
		return {
			ok: false,
			message: error instanceof Error ? (error.stack ?? error.message) : String(error),
			refusal:
				error instanceof ConversionError
					? { code: error.code, userMessage: error.userMessage }
					: null,
		};
	}
}
