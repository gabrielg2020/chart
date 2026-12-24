import {
	type Chart,
	type ExportFormat,
	ExportPixelLimits,
	type ExportQuerySchema,
} from '@chart/contract';
import type { Id, Page, Theme } from '@chart/diagram';
import type { z } from 'zod';
import { NotFoundError } from '../utils/errors.ts';
import { toFileName } from '../utils/fileNames.ts';
import type { PictureJob } from './pictures/job.ts';
import { type Asker, PictureQueue } from './pictures/PictureQueue.ts';
import { PictureWorker } from './pictures/PictureWorker.ts';
import type { AssetPaths, RenderChartOptions } from './render.ts';

const megabyte = 1024 * 1024;
const thumbnailSide = 640;

export interface ExportedFile {
	body: Uint8Array | string;
	contentType: string;
	fileName: string;
}

type Drawable = Pick<Chart, 'id' | 'revision' | 'title' | 'document'>;
type Picture = Uint8Array<ArrayBuffer>;
type ExportRequest = z.output<typeof ExportQuerySchema>;

const fileTypes: Record<ExportFormat, { extension: string; contentType: string }> = {
	png: { extension: 'png', contentType: 'image/png' },
	svg: { extension: 'svg', contentType: 'image/svg+xml; charset=utf-8' },
	mermaid: { extension: 'mmd', contentType: 'text/plain; charset=utf-8' },
	json: { extension: 'json', contentType: 'application/json; charset=utf-8' },
};

export interface PictureServiceOptions {
	draw: (job: PictureJob) => Promise<Picture>;
	/** The most unfinished drawings for everybody together. */
	drawingLimit: number;
	memoryLimitInBytes: number;
	/** The most pixels in an exported PNG, if fewer than usual. */
	maxPixels?: number;
}

/** Draws charts as files, one after another, and keeps the recent ones. */
export class PictureService {
	/** Newest last. */
	private readonly kept = new Map<string, Picture>();
	private bytesKept = 0;
	private readonly queue: PictureQueue;
	private readonly memoryLimitInBytes: number;
	private readonly pixelLimit: Pick<RenderChartOptions, 'maxPixels'>;

	constructor({ draw, drawingLimit, memoryLimitInBytes, maxPixels }: PictureServiceOptions) {
		this.queue = new PictureQueue({ draw, limit: drawingLimit });
		this.memoryLimitInBytes = memoryLimitInBytes;
		this.pixelLimit = maxPixels ? { maxPixels } : {};
	}

	thumbnail(chart: Drawable, theme: Theme, asker: Asker): Promise<Picture> {
		return this.drawOnce(chart, chart.document.pages[0] as Page, asker, {
			theme,
			background: 'solid',
			format: 'png',
			scale: 2,
			maxSide: thumbnailSide,
		});
	}

	async export(chart: Drawable, request: ExportRequest, asker: Asker): Promise<ExportedFile> {
		const { format } = request;
		const page = findPage(chart, request.page);
		const isWholeChart = format === 'json' || chart.document.pages.length === 1;
		const name = isWholeChart ? chart.title : `${chart.title} - ${page.name}`;
		const { extension, contentType } = fileTypes[format];
		return {
			body: await this.createFile(chart, page, request, asker),
			contentType,
			fileName: toFileName(name, extension),
		};
	}

	/** For an agent, who looks at a page once and then changes it, so nothing is kept. */
	drawPage(page: Page, options: RenderChartOptions, asker: Asker): Promise<Picture> {
		return this.queue.add(
			crypto.randomUUID(),
			() => ({ kind: 'picture', page: JSON.stringify(page), options }),
			asker,
		);
	}

	private createFile(
		chart: Drawable,
		page: Page,
		{ format, theme, background, scale }: ExportRequest,
		asker: Asker,
	): Promise<Picture> | string {
		switch (format) {
			case 'json':
				return `${JSON.stringify(chart.document, null, '\t')}\n`;
			case 'mermaid':
				return this.drawOnce(chart, page, asker, 'mermaid');
			case 'svg':
				// The scale means nothing here, so it must not make a second picture.
				return this.drawOnce(chart, page, asker, { theme, background, format, scale: 1 });
			case 'png':
				return this.drawOnce(chart, page, asker, {
					theme,
					background,
					format,
					scale,
					...this.pixelLimit,
				});
		}
	}

	private async drawOnce(
		{ id, revision }: Pick<Drawable, 'id' | 'revision'>,
		page: Page,
		asker: Asker,
		as: RenderChartOptions | 'mermaid',
	): Promise<Picture> {
		const key = JSON.stringify([id, revision, page.id, as]);
		const held = this.kept.get(key);
		if (held) {
			this.kept.delete(key);
			this.kept.set(key, held);
			return held;
		}
		const createJob = (): PictureJob => {
			const json = JSON.stringify(page);
			return as === 'mermaid'
				? { kind: 'mermaid', page: json }
				: { kind: 'picture', page: json, options: as };
		};
		const keep = (picture: Picture): void => this.keep(key, picture);
		return this.queue.add(key, createJob, asker, keep);
	}

	private keep(key: string, picture: Picture): void {
		this.kept.set(key, picture);
		this.bytesKept += picture.length;
		for (const [oldest, { length }] of this.kept) {
			if (this.bytesKept <= this.memoryLimitInBytes) return;
			this.kept.delete(oldest);
			this.bytesKept -= length;
		}
	}
}

/**
 * The owner and the people their links were sent to are served apart, each with a thread, a queue
 * and a memory of their own, so that no amount of asking through a link can hold the owner up.
 */
export interface Pictures {
	owner: PictureService;
	shared: PictureService;
	close(): Promise<void>;
}

export function createPictures(assets: AssetPaths): Pictures {
	const ownerThread = new PictureWorker({ assets });
	const sharedThread = new PictureWorker({ assets });
	return {
		owner: new PictureService({
			draw: (job) => ownerThread.draw(job),
			drawingLimit: 1_000,
			memoryLimitInBytes: 64 * megabyte,
		}),
		shared: new PictureService({
			draw: (job) => sharedThread.draw(job),
			drawingLimit: 8,
			memoryLimitInBytes: 32 * megabyte,
			maxPixels: ExportPixelLimits.shared,
		}),
		async close() {
			await Promise.all([ownerThread.close(), sharedThread.close()]);
		},
	};
}

function findPage({ id, document }: Drawable, pageId: Id | undefined): Page {
	const page = pageId
		? document.pages.find((candidate) => candidate.id === pageId)
		: document.pages[0];
	if (!page) {
		throw new NotFoundError(
			`Chart ${id} has no page ${pageId}`,
			'That page no longer exists.',
			'PAGE_NOT_FOUND',
		);
	}
	return page;
}
