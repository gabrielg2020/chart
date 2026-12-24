import type { Actor, Chart, ChartEvent } from '@chart/contract';
import {
	addNode,
	applyOperations,
	type ChartNode,
	createDocument,
	createNode,
	createPage,
	type Id,
	Limits,
	type Operation,
	type Page,
	patchNodes,
} from '@chart/diagram';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEditorStore, type EditorStore } from './editorStore.ts';
import { type EditorTransport, RefusedChangeError } from './sync.ts';

const owner: Actor = { kind: 'owner', name: 'You' };
const agent: Actor = { kind: 'agent', name: 'Claude' };

function sampleChart(): Chart {
	const nodes = {
		a: createNode({ id: 'a', shape: 'general.rectangle' }),
		b: createNode({ id: 'b', shape: 'general.rectangle' }),
	};
	return {
		id: 'chart',
		title: 'Sample',
		folder: null,
		revision: 1,
		nodeCount: 2,
		edgeCount: 0,
		createdAt: '2026-01-01T00:00:00.000Z',
		updatedAt: '2026-01-01T00:00:00.000Z',
		deletedAt: null,
		lastEditedBy: owner,
		shared: false,
		document: createDocument([createPage({ id: 'page', nodes })]),
	};
}

/** Stands in for the API: applies batches in the order they arrive and tells every listener. */
class FakeServer implements EditorTransport {
	chart = sampleChart();
	listeners: ((event: ChartEvent) => void)[] = [];
	offline = false;
	refuse = false;
	refuses: ((operations: Operation[]) => boolean) | null = null;
	/** Applies batches, but the answer never arrives. */
	loseAnswers = false;
	/** Answers without telling listeners, as if the event stream had dropped. */
	silent = false;
	sent: Id[] = [];
	private readonly revisions = new Map<Id, number>();

	apply(batchId: Id, operations: Operation[], actor: Actor): number {
		this.chart = {
			...this.chart,
			revision: this.chart.revision + 1,
			document: applyOperations(this.chart.document, operations),
		};
		const { revision } = this.chart;
		this.revisions.set(batchId, revision);
		if (!this.silent) {
			for (const listener of this.listeners) {
				listener({ type: 'operations', revision, batchId, actor, operations });
			}
		}
		return revision;
	}

	async send(batchId: Id, operations: Operation[]): Promise<number> {
		await Promise.resolve();
		if (this.offline) throw new TypeError('Failed to fetch');
		if (this.refuse || this.refuses?.(operations)) {
			throw new RefusedChangeError('refused', 'That change could not be saved.');
		}
		this.sent.push(batchId);
		const revision = this.revisions.get(batchId) ?? this.apply(batchId, operations, owner);
		if (this.loseAnswers) throw new TypeError('Failed to fetch');
		return revision;
	}

	/** Puts an older copy of the chart back, as restoring a backup does. */
	goBackTo(chart: Chart): void {
		this.chart = chart;
		this.revisions.clear();
	}

	async fetchChart(): Promise<Chart> {
		if (this.offline) throw new TypeError('Failed to fetch');
		return this.chart;
	}
}

function patch(id: Id, fields: Partial<ChartNode>): (page: Page) => Page {
	return (page) => ({
		...page,
		nodes: { ...page.nodes, [id]: { ...(page.nodes[id] as ChartNode), ...fields } },
	});
}

function node(store: EditorStore, id: Id): ChartNode | undefined {
	return store.getState().document.pages[0]?.nodes[id];
}

let server: FakeServer;
let store: EditorStore;

beforeEach(() => {
	vi.useFakeTimers();
	server = new FakeServer();
	store = createEditorStore(server.chart, server);
	server.listeners.push((event) => store.actions.receive(event));
});

afterEach(() => {
	store.actions.dispose();
	vi.useRealTimers();
});

describe('saving', () => {
	it('shows a change at once and settles to saved', async () => {
		store.actions.change(patch('a', { x: 50 }));
		expect(node(store, 'a')?.x).toBe(50);
		expect(store.getState().saveState).toBe('saving');
		await vi.runAllTimersAsync();
		expect(store.getState().saveState).toBe('saved');
		expect(server.chart.document).toEqual(store.getState().document);
	});

	it('folds changes made while one is being sent into a single next batch', async () => {
		store.actions.change(patch('a', { x: 1 }));
		store.actions.change(patch('a', { x: 2 }));
		store.actions.change(patch('b', { y: 3 }));
		await vi.runAllTimersAsync();
		expect(server.sent).toHaveLength(2);
		expect(server.chart.document).toEqual(store.getState().document);
	});

	it('keeps changes while offline and sends them afterwards', async () => {
		server.offline = true;
		store.actions.change(patch('a', { x: 50 }));
		await vi.advanceTimersByTimeAsync(3_000);
		expect(store.getState().saveState).toBe('offline');
		expect(store.actions.hasUnsavedChanges()).toBe(true);
		server.offline = false;
		await vi.runAllTimersAsync();
		expect(store.getState().saveState).toBe('saved');
		expect(server.chart.document.pages[0]?.nodes.a?.x).toBe(50);
	});

	it('drops a refused change, says why and returns to the saved chart', async () => {
		server.refuse = true;
		store.actions.change(patch('a', { x: 50 }));
		await vi.runAllTimersAsync();
		expect(node(store, 'a')?.x).toBe(0);
		expect(store.getState().problem).toBe('That change could not be saved.');
		expect(store.getState().canUndo).toBe(false);
	});

	it('settles from the answer alone when the event stream is quiet', async () => {
		server.silent = true;
		store.actions.change(patch('a', { x: 50 }));
		store.actions.change(patch('a', { x: 60 }));
		await vi.runAllTimersAsync();
		expect(store.getState().saveState).toBe('saved');
		expect(node(store, 'a')?.x).toBe(60);
	});

	it('sends a change again exactly as it was when its answer was lost', async () => {
		server.silent = true;
		server.loseAnswers = true;
		store.actions.change(patch('a', { text: 'mine' }));
		await vi.advanceTimersByTimeAsync(100);
		server.apply(
			'theirs',
			[{ type: 'patchNode', pageId: 'page', id: 'a', patch: { text: 'theirs' } }],
			agent,
		);
		store.actions.change(patch('b', { x: 5 }));
		server.loseAnswers = false;
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		await vi.runAllTimersAsync();
		expect(new Set(server.sent).size).toBe(2);
		expect(node(store, 'a')?.text).toBe('theirs');
		expect(store.getState().document).toEqual(server.chart.document);
		expect(store.getState().saveState).toBe('saved');
	});

	it('is not offline when only the answer was lost', async () => {
		server.loseAnswers = true;
		store.actions.change(patch('a', { x: 50 }));
		await vi.advanceTimersByTimeAsync(100);
		expect(store.getState().saveState).toBe('saved');
	});

	it('loses only the change that was refused', async () => {
		server.offline = true;
		store.actions.change(patch('a', { x: 1 }));
		await vi.advanceTimersByTimeAsync(10);
		for (const x of [2, 666, 4]) store.actions.change(patch(x === 666 ? 'b' : 'a', { x }));
		server.refuses = (operations) => JSON.stringify(operations).includes('666');
		server.offline = false;
		await vi.runAllTimersAsync();
		expect(node(store, 'a')?.x).toBe(4);
		expect(node(store, 'b')?.x).toBe(0);
		expect(store.getState().problem).toBe('That change could not be saved.');
		expect(store.getState().document).toEqual(server.chart.document);
	});

	it('sends a long time offline in batches the server will take', async () => {
		server.refuses = (operations) => operations.length > Limits.operationsPerBatch;
		server.offline = true;
		const nodes = Array.from({ length: 1_000 }, (_, at) =>
			createNode({ id: `n${at}`, shape: 'general.rectangle' }),
		);
		store.actions.change((page) => nodes.reduce(addNode, page));
		for (let x = 1; x <= 15; x += 1) {
			store.actions.change((page) =>
				patchNodes(
					page,
					nodes.map(({ id }) => id),
					{ x },
				),
			);
		}
		server.offline = false;
		await vi.runAllTimersAsync();
		expect(store.getState()).toMatchObject({ saveState: 'saved', problem: null, canUndo: true });
		expect(server.chart.document.pages[0]?.nodes.n999?.x).toBe(15);
	});
});

describe('someone else editing at the same time', () => {
	const move = (id: Id, x: number): Operation[] => [
		{ type: 'patchNode', pageId: 'page', id, patch: { x } },
	];

	it('merges changes to different shapes and to different fields of one shape', async () => {
		store.actions.change(patch('a', { y: 10 }));
		server.apply('theirs-1', move('b', 70), agent);
		server.apply('theirs-2', move('a', 80), agent);
		await vi.runAllTimersAsync();
		expect(node(store, 'a')).toMatchObject({ x: 80, y: 10 });
		expect(node(store, 'b')?.x).toBe(70);
		expect(store.getState().document).toEqual(server.chart.document);
	});

	it('keeps a drag going on top of their change', () => {
		store.actions.preview(patch('a', { x: 33 }));
		server.apply('theirs', move('b', 70), agent);
		expect(node(store, 'a')?.x).toBe(33);
		expect(node(store, 'b')?.x).toBe(70);
		store.actions.cancelPreview();
		expect(node(store, 'a')?.x).toBe(0);
	});

	it('marks what an agent changed and stops marking it after a moment', async () => {
		server.apply('theirs', move('b', 70), agent);
		expect([...store.getState().highlights]).toEqual(['b']);
		expect(store.getState().agentActivity).toMatchObject({ actor: agent, count: 1 });
		await vi.runAllTimersAsync();
		expect(store.getState().highlights.size).toBe(0);
	});

	it('fetches the chart again after missing an event', async () => {
		server.silent = true;
		server.apply('missed', move('b', 70), agent);
		server.silent = false;
		server.apply('seen', move('b', 90), agent);
		await vi.runAllTimersAsync();
		expect(node(store, 'b')?.x).toBe(90);
		store.actions.change(patch('a', { x: 5 }));
		await vi.runAllTimersAsync();
		expect(store.getState().document).toEqual(server.chart.document);
	});

	it('catches up after reconnecting', async () => {
		server.silent = true;
		server.apply('missed', move('b', 70), agent);
		store.actions.setConnected(false);
		expect(store.getState().saveState).toBe('offline');
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		await vi.runAllTimersAsync();
		expect(node(store, 'b')?.x).toBe(70);
		expect(store.getState().saveState).toBe('saved');
	});

	it('notices an event that lands while the chart is being fetched', async () => {
		server.silent = true;
		server.apply('missed', move('b', 70), agent);
		const { fetchChart } = server;
		server.fetchChart = async () => {
			const chart = await fetchChart.call(server);
			await new Promise((resolve) => setTimeout(resolve, 80));
			return chart;
		};
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		await vi.advanceTimersByTimeAsync(20);
		server.silent = false;
		server.apply('meanwhile', move('b', 90), agent);
		await vi.runAllTimersAsync();
		expect(node(store, 'b')?.x).toBe(90);
	});

	it('keeps trying to fetch the chart, and does not say it is saved meanwhile', async () => {
		server.silent = true;
		server.apply('missed', move('b', 70), agent);
		server.offline = true;
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		await vi.advanceTimersByTimeAsync(30_000);
		expect(store.getState().saveState).toBe('offline');
		server.offline = false;
		await vi.runAllTimersAsync();
		expect(node(store, 'b')?.x).toBe(70);
		expect(store.getState().saveState).toBe('saved');
	});

	it('hears about a new name and the bin after being disconnected', async () => {
		store.actions.setConnected(false);
		server.chart = { ...server.chart, title: 'Renamed', deletedAt: '2026-01-02T00:00:00.000Z' };
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		await vi.runAllTimersAsync();
		expect(store.getState()).toMatchObject({
			title: 'Renamed',
			deletedElsewhere: true,
			readOnly: true,
		});
	});

	it('keeps a name and a move to the bin that it hears about while fetching the chart', async () => {
		const fetched = Promise.withResolvers<Chart>();
		vi.spyOn(server, 'fetchChart').mockReturnValueOnce(fetched.promise);
		store.actions.setConnected(false);
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		store.actions.receive({ type: 'details', title: 'Newer', folder: 'Work' });
		store.actions.receive({ type: 'deleted' });
		fetched.resolve(server.chart);
		await vi.runAllTimersAsync();
		expect(store.getState()).toMatchObject({
			title: 'Newer',
			folder: 'Work',
			deletedElsewhere: true,
			readOnly: true,
		});
	});

	it('can be changed again once it is out of the bin', async () => {
		store.actions.receive({ type: 'deleted' });
		expect(store.getState()).toMatchObject({ deletedElsewhere: true, readOnly: true });
		store.actions.receive({ type: 'restored' });
		expect(store.getState()).toMatchObject({ deletedElsewhere: false, readOnly: false });
	});

	it('follows a server that went back to an older copy, and sends what is new again', async () => {
		const backup = server.chart;
		for (const x of [1, 2, 3]) {
			store.actions.change(patch('a', { x }));
			await vi.advanceTimersByTimeAsync(10);
		}
		store.actions.setConnected(false);
		server.goBackTo(backup);
		store.actions.change(patch('b', { text: 'new' }));
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		await vi.runAllTimersAsync();
		expect(node(store, 'a')?.x).toBe(0);
		expect(node(store, 'b')?.text).toBe('new');
		expect(store.getState().problem).toMatch(/older copy/);
		expect(store.getState().document).toEqual(server.chart.document);
	});

	it('sends a saved change again when the server went back before its event arrived', async () => {
		server.silent = true;
		server.apply('theirs', [{ type: 'removeNode', pageId: 'page', id: 'a' }], agent);
		const backup = server.chart;
		store.actions.change(patch('b', { text: 'mine' }));
		await vi.advanceTimersByTimeAsync(10);
		store.actions.setConnected(false);
		server.goBackTo(backup);
		server.silent = false;
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		await vi.runAllTimersAsync();
		expect(server.chart.document.pages[0]?.nodes.b?.text).toBe('mine');
		expect(store.getState().document).toEqual(server.chart.document);
	});

	it('does not make changes twice when the chart it fetched already has them', async () => {
		const [first] = server.chart.document.pages as [Page];
		const [two, three] = ['two', 'three'].map((id) => createPage({ id })) as [Page, Page];
		const show = (pages: Page[]): void =>
			store.actions.changeDocument((document) => ({ ...document, pages }));
		show([first, two, three]);
		await vi.runAllTimersAsync();
		const fetched = Promise.withResolvers<Chart>();
		vi.spyOn(server, 'fetchChart').mockReturnValueOnce(fetched.promise);
		store.actions.setConnected(false);
		store.actions.receive({ type: 'ready', revision: server.chart.revision });

		store.actions.change(patch('b', { text: 'sent first' }));
		await Promise.resolve();
		const send = server.send.bind(server);
		vi.spyOn(server, 'send').mockImplementationOnce(async (batchId, operations) => {
			await send(batchId, operations);
			return new Promise<number>(() => undefined);
		});
		show([store.getState().document.pages[0] as Page, three, two]);
		show([three, two]);
		await vi.advanceTimersByTimeAsync(10);
		fetched.resolve(server.chart);
		await vi.advanceTimersByTimeAsync(10);
		expect(server.chart.document.pages.map((page) => page.id)).toEqual(['three', 'two']);
		expect(store.getState().document).toEqual(server.chart.document);
	});

	it('keeps pages in place when it fetches a chart that has a change still being sent', async () => {
		server.silent = true;
		const [first] = server.chart.document.pages as [Page];
		const [two, three] = ['two', 'three'].map((id) => createPage({ id })) as [Page, Page];
		const answer = Promise.withResolvers<void>();
		const send = server.send.bind(server);
		vi.spyOn(server, 'send')
			.mockImplementationOnce(send)
			.mockImplementationOnce(async (batchId, operations) => {
				const revision = await send(batchId, operations);
				await answer.promise;
				return revision;
			});
		store.actions.change(patch('b', { text: 'sent first' }));
		store.actions.changeDocument((document) => ({ ...document, pages: [first, two] }));
		store.actions.changeDocument((document) => ({ ...document, pages: [three, first, two] }));
		const orders = new Set<string>();
		store.subscribe(({ document }) => orders.add(document.pages.map(({ id }) => id).join(' ')));

		await vi.advanceTimersByTimeAsync(10);
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		await vi.advanceTimersByTimeAsync(10);
		answer.resolve();
		await vi.advanceTimersByTimeAsync(10);
		expect([...orders]).toEqual(['three page two']);
		expect(store.getState().document).toEqual(server.chart.document);
		expect(store.getState().saveState).toBe('saved');
	});

	it('keeps changes in order when it sends them again to a server that went back', async () => {
		server.silent = true;
		server.apply('theirs', [{ type: 'removeNode', pageId: 'page', id: 'a' }], agent);
		const backup = server.chart;
		store.actions.change((page) =>
			addNode(page, createNode({ id: 'c', shape: 'general.rectangle' })),
		);
		await vi.advanceTimersByTimeAsync(10);
		server.offline = true;
		store.actions.undo();
		await vi.advanceTimersByTimeAsync(10);
		store.actions.setConnected(false);
		server.goBackTo(backup);
		server.offline = false;
		store.actions.setConnected(true);
		await vi.advanceTimersByTimeAsync(10);
		server.silent = false;
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		await vi.runAllTimersAsync();
		expect(server.chart.document.pages[0]?.nodes.c).toBeUndefined();
		expect(store.getState().document).toEqual(server.chart.document);
	});

	it('does not build on its old copy while it fetches the one the server went back to', async () => {
		const backup = server.chart;
		for (const x of [1, 2]) {
			store.actions.change(patch('a', { x }));
			await vi.advanceTimersByTimeAsync(10);
		}
		store.actions.setConnected(false);
		server.goBackTo(backup);
		server.silent = true;
		server.apply('theirs', [{ type: 'removeNode', pageId: 'page', id: 'b' }], agent);
		server.silent = false;
		const fetched = Promise.withResolvers<Chart>();
		vi.spyOn(server, 'fetchChart').mockReturnValueOnce(fetched.promise);
		store.actions.receive({ type: 'ready', revision: server.chart.revision });
		server.apply('second', [{ type: 'patchPage', pageId: 'page', name: 'Two' }], agent);
		const asRead = server.chart;
		server.apply('third', [{ type: 'patchPage', pageId: 'page', name: 'Three' }], agent);
		fetched.resolve(asRead);
		await vi.runAllTimersAsync();
		expect(store.getState().document).toEqual(server.chart.document);
	});

	it('drops the selection of a shape they removed', () => {
		store.actions.select(['a', 'b']);
		server.apply('theirs', [{ type: 'removeNode', pageId: 'page', id: 'b' }], agent);
		expect([...store.getState().selection]).toEqual(['a']);
	});

	it('undoes only what was done here', async () => {
		store.actions.change(patch('a', { x: 50 }));
		server.apply(
			'theirs',
			[{ type: 'patchNode', pageId: 'page', id: 'a', patch: { text: 'Theirs' } }],
			agent,
		);
		await vi.runAllTimersAsync();
		store.actions.undo();
		await vi.runAllTimersAsync();
		expect(node(store, 'a')).toMatchObject({ x: 0, text: 'Theirs' });
		expect(server.chart.document).toEqual(store.getState().document);
	});
});

describe('undo and redo', () => {
	it('goes back and forward again', () => {
		store.actions.change(patch('a', { x: 1 }));
		store.actions.change(patch('a', { x: 2 }));
		store.actions.undo();
		expect(node(store, 'a')?.x).toBe(1);
		store.actions.undo();
		expect(node(store, 'a')?.x).toBe(0);
		expect(store.getState().canUndo).toBe(false);
		store.actions.redo();
		store.actions.redo();
		expect(node(store, 'a')?.x).toBe(2);
		expect(store.getState().canRedo).toBe(false);
	});

	it('forgets what was undone once something new is done', () => {
		store.actions.change(patch('a', { x: 1 }));
		store.actions.undo();
		store.actions.change(patch('a', { x: 5 }));
		expect(store.getState().canRedo).toBe(false);
	});

	it('undoes a run of merged changes as one', () => {
		store.actions.change(patch('a', { x: 1 }), { mergeKey: 'slide' });
		store.actions.change(patch('a', { x: 2, y: 4 }), { mergeKey: 'slide' });
		store.actions.change(patch('a', { x: 3 }), { mergeKey: 'slide' });
		store.actions.undo();
		expect(node(store, 'a')).toMatchObject({ x: 0, y: 0 });
		store.actions.redo();
		expect(node(store, 'a')).toMatchObject({ x: 3, y: 4 });
	});

	it('adds no step for a change that changes nothing', () => {
		store.actions.change((page) => ({ ...page }));
		expect(store.getState().canUndo).toBe(false);
	});

	it('saves a whole drag as one step', () => {
		for (let x = 1; x <= 20; x += 1) store.actions.preview(patch('a', { x }));
		store.actions.commitPreview();
		store.actions.undo();
		expect(node(store, 'a')?.x).toBe(0);
		expect(store.getState().canUndo).toBe(false);
	});
});

describe('a change that finishes in the background', () => {
	it('leaves typing alone when asked to', () => {
		store.actions.startTextEdit('a');
		store.actions.preview(patch('a', { text: 'typed' }));
		store.actions.change(patch('b', { x: 90 }), { keepPreview: true });
		expect(node(store, 'a')?.text).toBe('typed');
		expect(node(store, 'b')?.x).toBe(90);
		store.actions.commitPreview();
		expect(node(store, 'a')?.text).toBe('typed');
		store.actions.undo();
		store.actions.undo();
		expect(store.getState().document).toEqual(server.chart.document);
	});
});

describe('a read-only chart', () => {
	it('ignores changes', () => {
		const viewer = createEditorStore(server.chart, server, { readOnly: true });
		viewer.actions.change(patch('a', { x: 50 }));
		viewer.actions.preview(patch('a', { x: 50 }));
		expect(node(viewer, 'a')?.x).toBe(0);
		viewer.actions.dispose();
	});
});
