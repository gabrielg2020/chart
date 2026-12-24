import type { Chart } from '@chart/contract';
import { ExportQuerySchema } from '@chart/contract';
import { createDocument, createPage } from '@chart/diagram';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PictureJob } from './pictures/job.ts';
import type { Asker } from './pictures/PictureQueue.ts';
import { PictureService } from './pictures.ts';

const megabyte = 1024 * 1024;
const owner: Asker = { name: 'owner', limit: 100 };
const chart: Pick<Chart, 'id' | 'revision' | 'title' | 'document'> = {
	id: 'chart',
	revision: 1,
	title: 'Checkout',
	document: createDocument(),
};
const picture = new Uint8Array(8);

const draw = vi.fn<(job: PictureJob) => Promise<Uint8Array<ArrayBuffer>>>();
let pictures: PictureService;

beforeEach(() => {
	draw.mockReset().mockResolvedValue(picture);
	pictures = new PictureService({ draw, drawingLimit: 100, memoryLimitInBytes: 64 * megabyte });
});

function exportAs(query: Record<string, unknown>) {
	return pictures.export(chart, ExportQuerySchema.parse(query), owner);
}

describe('PictureService', () => {
	it('draws a picture once for each revision and theme, however often it is asked for', async () => {
		const ask = () => pictures.thumbnail(chart, 'light', owner);
		await Promise.all([ask(), ask()]);
		await ask();
		expect(draw).toHaveBeenCalledTimes(1);
		await pictures.thumbnail(chart, 'dark', owner);
		await pictures.thumbnail({ ...chart, revision: 2 }, 'light', owner);
		expect(draw).toHaveBeenCalledTimes(3);
	});

	it('draws a PNG for each scale, but an SVG or Mermaid only once', async () => {
		for (const scale of [1, 2, 3, 4]) await exportAs({ format: 'png', scale });
		expect(draw).toHaveBeenCalledTimes(4);
		for (const scale of [1, 2, 3, 4]) {
			await exportAs({ format: 'svg', scale });
			await exportAs({ format: 'mermaid', scale, theme: scale > 2 ? 'dark' : 'light' });
		}
		expect(draw).toHaveBeenCalledTimes(6);
	});

	it('writes JSON without waiting for a drawing', async () => {
		draw.mockReturnValue(new Promise(() => undefined));
		void exportAs({ format: 'png' });
		const { body } = await exportAs({ format: 'json' });
		expect(JSON.parse(String(body))).toEqual(chart.document);
	});

	it('tries again after a failure', async () => {
		draw.mockRejectedValueOnce(new Error('no memory'));
		await expect(pictures.thumbnail(chart, 'light', owner)).rejects.toThrow('no memory');
		await expect(pictures.thumbnail(chart, 'light', owner)).resolves.toBe(picture);
	});

	it('keeps a picture that was finished after whoever asked had left', async () => {
		const visitor = new AbortController();
		const drawing = Promise.withResolvers<Uint8Array<ArrayBuffer>>();
		draw.mockReturnValueOnce(drawing.promise);
		const asked = pictures.thumbnail(chart, 'light', { ...owner, signal: visitor.signal });
		visitor.abort();
		await expect(asked).rejects.toThrow('left');
		drawing.resolve(picture);
		await vi.waitFor(() =>
			expect(pictures.thumbnail(chart, 'light', owner)).resolves.toBe(picture),
		);
		expect(draw).toHaveBeenCalledTimes(1);
	});

	it('lets go of the pictures nobody has asked for lately when they fill the memory', async () => {
		draw.mockImplementation(async () => new Uint8Array(30 * megabyte));
		const ask = (revision: number) => pictures.thumbnail({ ...chart, revision }, 'light', owner);
		for (const revision of [1, 2, 1, 3]) await ask(revision);
		expect(draw).toHaveBeenCalledTimes(3);
		await ask(1);
		expect(draw).toHaveBeenCalledTimes(3);
		await ask(2);
		expect(draw).toHaveBeenCalledTimes(4);
	});

	it('draws for an agent every time, because it looks again after a change', async () => {
		const page = createPage();
		const options = { theme: 'light', background: 'solid', format: 'png', scale: 2 } as const;
		await pictures.drawPage(page, options, owner);
		await pictures.drawPage(page, options, owner);
		expect(draw).toHaveBeenCalledTimes(2);
		expect(draw).toHaveBeenCalledWith({ kind: 'picture', page: JSON.stringify(page), options });
	});
});
