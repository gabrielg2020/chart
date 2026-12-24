import type { LayoutDirection } from '@chart/contract';
import {
	type ChartNode,
	createDocument,
	createNode,
	createPage,
	nodeOuterRect,
	rectsOverlap,
} from '@chart/diagram';
import { describe, expect, it, vi } from 'vitest';
import { readImport } from './imports.ts';
import { LayoutTimeoutError } from './layout/errors.ts';
import { LayoutWorker } from './layout/LayoutWorker.ts';

describe('importing JSON', () => {
	const node = createNode({ shape: 'aws.lambda', text: 'Lambda' });
	const document = createDocument([createPage({ nodes: { [node.id]: node } })]);

	it('gives back exactly what was exported', async () => {
		const imported = await readImport('json', JSON.stringify(document));
		expect(imported).toEqual({ document, warnings: [] });
	});

	it.each([
		['text', 'hello'],
		['some other JSON', '{"name": "chart", "version": "1.0.0"}'],
		['a list', '[1, 2]'],
		['nothing', 'null'],
	])('says that %s is not a chart', async (_name, content) => {
		await expect(readImport('json', content)).rejects.toMatchObject({
			userMessage: 'That file is not a chart saved from here as JSON.',
		});
	});

	it('says what is wrong with a chart that was changed by hand', async () => {
		const broken = JSON.stringify(document).replace('"width":64', '"width":"wide"');
		await expect(readImport('json', broken)).rejects.toMatchObject({
			userMessage: expect.stringMatching(/damaged.*width/),
		});
	});
});

// A thread takes about a second to start from source, and longer while other tests run.
describe('importing Mermaid', { timeout: 30_000 }, () => {
	it.each([
		['flowchart BT', 'A --> B', -1, 'y'],
		['flowchart LR', 'A --> B', 1, 'x'],
		['erDiagram', 'direction LR\nA ||--o{ B : has', 1, 'x'],
	] as const)('arranges %s the way it says', async (heading, body, sign, axis) => {
		const { document } = await readImport('mermaid', `${heading}\n${body}`);
		const { A, B } = document.pages[0]?.nodes ?? {};
		expect(Math.sign((B?.[axis] ?? 0) - (A?.[axis] ?? 0))).toBe(sign);
	});

	it('is not held up by a great many empty lines', async () => {
		await readImport('mermaid', 'flowchart LR\nA --> B');
		const started = performance.now();
		await readImport('mermaid', `flowchart LR\nA --> B${'\n'.repeat(900_000)}`);
		expect(performance.now() - started).toBeLessThan(2_000);
	});

	it('puts shapes in rows when arranging them takes too long, and says so', async () => {
		vi.spyOn(LayoutWorker.prototype, 'arrange').mockRejectedValueOnce(
			new LayoutTimeoutError('Gave up on a page'),
		);
		const lines = Array.from({ length: 30 }, (_, index) => `n${index} --> n${index + 1}`);
		const { document, warnings } = await readImport('mermaid', `flowchart LR\n${lines.join('\n')}`);
		const nodes = Object.values(document.pages[0]?.nodes ?? {});
		expect(warnings).toEqual([expect.stringContaining('too large to arrange')]);
		expect(new Set(nodes.map(({ y }) => y)).size).toBeGreaterThan(2);
		const isCovered = nodes.some((node) =>
			nodes.some(
				(other) => other !== node && rectsOverlap(nodeOuterRect(node), nodeOuterRect(other)),
			),
		);
		expect(isCovered).toBe(false);
	});
});

describe('importing Mermaid', () => {
	it('reads the way the diagram says, unless told otherwise', async () => {
		const placesOf = async (direction?: LayoutDirection): Promise<ChartNode[]> => {
			const { document } = await readImport('mermaid', 'graph TD\n  a[A] --> b[B]', direction);
			return ['A', 'B'].flatMap((text) =>
				Object.values(document.pages[0]?.nodes ?? {}).filter((node) => node.text === text),
			);
		};
		const [a, b] = await placesOf();
		expect(b?.y).toBeGreaterThan(a?.y ?? 0);
		const [left, right] = await placesOf('right');
		expect(right?.x).toBeGreaterThan(left?.x ?? 0);
		expect(right?.y).toBe(left?.y);
	});
});
