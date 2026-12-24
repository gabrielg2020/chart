import { createNode, createPage } from '@chart/diagram';
import { afterEach, describe, expect, it } from 'vitest';
import { DefaultAssetPaths } from '../render.ts';
import type { PictureJob } from './job.ts';
import { PictureWorker, type PictureWorkerOptions } from './PictureWorker.ts';

const node = createNode({ shape: 'aws.lambda', text: 'Orders' });
const page = JSON.stringify(createPage({ nodes: { [node.id]: node } }));
const png: PictureJob = {
	kind: 'picture',
	page,
	options: { theme: 'light', background: 'solid', scale: 1, format: 'png' },
};
const svg: PictureJob = { ...png, options: { ...png.options, format: 'svg' } };
const mermaid: PictureJob = { kind: 'mermaid', page };

let worker: PictureWorker;

function start(options: Partial<PictureWorkerOptions> = {}): PictureWorker {
	worker = new PictureWorker({ assets: DefaultAssetPaths, ...options });
	return worker;
}

async function drawText(job: PictureJob): Promise<string> {
	return new TextDecoder().decode(await worker.draw(job));
}

afterEach(() => worker.close());

// A thread takes about a second to start from source, and longer while other tests run.
describe('PictureWorker', { timeout: 30_000 }, () => {
	it('draws every format on a thread of its own', async () => {
		start();
		expect(Buffer.from(await worker.draw(png)).toString('latin1', 1, 4)).toBe('PNG');
		expect(await drawText(svg)).toMatch(/^<svg/);
		expect(await drawText(mermaid)).toContain('Orders');
	});

	it('lets go of each drawing before it starts the next', async () => {
		start();
		const corner = createNode({ shape: 'general.rectangle', x: 5_000, y: 3_000 });
		const large = createPage({ nodes: { [node.id]: node, [corner.id]: corner } });
		const job: PictureJob = { ...png, page: JSON.stringify(large) };
		await worker.draw(job);
		const before = process.memoryUsage().rss;
		// Each of these takes about 130 MB while it is drawn.
		for (let count = 0; count < 8; count += 1) await worker.draw(job);
		expect(process.memoryUsage().rss - before).toBeLessThan(400 * 1024 * 1024);
	});

	it('says what is wrong with a page, and draws the next one', async () => {
		start();
		await expect(worker.draw({ ...png, page: '{"nodes":' })).rejects.toMatchObject({
			code: 'DRAWING_FAILED',
			status: 500,
		});
		expect(await drawText(mermaid)).toContain('Orders');
	});

	it('gives up on a drawing that takes too long, and starts again with a new thread', async () => {
		start({ timeLimitInMs: 0 });
		await expect(worker.draw(png)).rejects.toThrow('Gave up');
		await expect(worker.draw(png)).rejects.toThrow('Gave up');
	});

	it('ends an idle thread, and starts another when it is needed', async () => {
		start({ idleLimitInMs: 1 });
		await worker.draw(mermaid);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(await drawText(mermaid)).toContain('Orders');
	});

	it('fails what it is drawing when it is closed, and takes nothing more', async () => {
		start();
		const drawing = expect(worker.draw(png)).rejects.toMatchObject({ code: 'DRAWING_FAILED' });
		await worker.close();
		await drawing;
		await expect(worker.draw(png)).rejects.toThrow('stopping');
	});
});
