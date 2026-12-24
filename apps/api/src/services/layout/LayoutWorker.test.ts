import { createEdge, createNode, createPage, nodeEndpoint, type Page } from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { LayoutTimeoutError } from './errors.ts';
import type { LayoutJob } from './job.ts';
import { LayoutWorker } from './LayoutWorker.ts';

const shapes = ['a', 'b'].map((id) => createNode({ id, shape: 'aws.lambda', text: id }));
const page: Page = createPage({
	nodes: Object.fromEntries(shapes.map((node) => [node.id, node])),
	edges: {
		line: createEdge({ id: 'line', source: nodeEndpoint('a'), target: nodeEndpoint('b') }),
	},
});
const job: LayoutJob = {
	page,
	options: { direction: 'right', spacing: 'normal' },
	way: 'along lines',
};

// A thread takes about a second to start from source, and longer while other tests run.
describe('LayoutWorker', { timeout: 30_000 }, () => {
	it('arranges pages one after another, and gives an arranged one back as it is', async () => {
		const worker = new LayoutWorker();
		const [first, second] = await Promise.all([worker.arrange(job), worker.arrange(job)]);
		expect(first.nodes.b?.x).toBeGreaterThan(first.nodes.a?.x ?? 0);
		expect(second).toEqual(first);
		expect(await worker.arrange({ ...job, page: first })).toBe(first);
	});

	it('says that a page could not be arranged, and arranges the next one', async () => {
		const worker = new LayoutWorker();
		const broken = { ...job, page: { ...page, nodes: { a: null } } } as unknown as LayoutJob;
		await expect(worker.arrange(broken)).rejects.toMatchObject({
			code: 'LAYOUT_FAILED',
			userMessage: 'This page could not be arranged. Nothing was changed.',
		});
		expect(Object.keys((await worker.arrange(job)).nodes)).toEqual(['a', 'b']);
	});

	it('gives up on a page that takes too long, and starts again with a new thread', async () => {
		const worker = new LayoutWorker({ timeLimitInMs: 0 });
		await expect(worker.arrange(job)).rejects.toBeInstanceOf(LayoutTimeoutError);
		await expect(worker.arrange(job)).rejects.toMatchObject({ code: 'LAYOUT_TOO_SLOW' });
	});

	it('ends an idle thread, and starts another when it is needed', async () => {
		const worker = new LayoutWorker({ idleLimitInMs: 1 });
		await worker.arrange(job);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect((await worker.arrange(job)).nodes.b?.x).toBeGreaterThan(0);
	});
});
