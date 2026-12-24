import type { ChartEvent } from '@chart/contract';
import {
	addNode,
	type ChartDocument,
	createNode,
	type Id,
	moveElements,
	type Operation,
	type Page,
	placeInContainers,
} from '@chart/diagram';
import { closeWhenSaved } from '../apps/web/src/editor/state/closeWhenSaved.ts';
import { createEditorStore, type EditorStore } from '../apps/web/src/editor/state/editorStore.ts';
import type { EditorTransport } from '../apps/web/src/editor/state/sync.ts';
import { firstDifference } from './compare.ts';
import { type Diary, DiaryPageId, writeInDiary } from './Diary.ts';
import type { Random } from './Random.ts';
import type { RandomEdits } from './RandomEdits.ts';
import { ForbiddenText, type SimulatedServer } from './SimulatedServer.ts';

/** How the network treats one tab. Likelihoods are from 0 to 1. */
export interface Network {
	lostRequests: number;
	lostAnswers: number;
	failedFetches: number;
	/** Also loses, repeats and reorders single events, which a real event stream never does. */
	mixesUpEvents: boolean;
}

export const GoodNetwork: Network = {
	lostRequests: 0,
	lostAnswers: 0,
	failedFetches: 0,
	mixesUpEvents: false,
};

export interface TabOptions {
	name: string;
	server: SimulatedServer;
	random: Random;
	edits: RandomEdits;
	diary: Diary;
	network: Network;
}

function wait(milliseconds: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** What `fetch` rejects with when no answer arrives. */
function unreachable(): TypeError {
	return new TypeError('Failed to fetch');
}

/** One browser tab: the real editor store, a network that misbehaves and somebody drawing. */
export class SimulatedTab {
	readonly store: EditorStore;
	network: Network;
	private isOnline = true;
	private hasLeft = false;
	private notesWritten = 0;
	private isDragging = false;
	/** Goes up with every connection, so that what an old one still brings is ignored. */
	private connection = 0;
	private lastDelivery = 0;
	private stopListening = (): void => undefined;

	constructor(private readonly options: TabOptions) {
		this.network = options.network;
		this.store = createEditorStore(options.server.fetchChart(), this.createTransport());
		this.connect();
	}

	get document(): ChartDocument {
		return this.store.getState().document;
	}

	/** Does one thing that somebody might do, and notes in the diary what that changed there. */
	act(): void {
		const before = this.document;
		this.options.random.pick(this.waysToAct())();
		this.options.diary.record(before, this.document);
	}

	/** Moves every shape on a page at once, as somebody nudging a whole drawing would. */
	nudge(pageId: Id): void {
		const { x, y } = this.options.random.point(20);
		this.store.actions.changeDocument((document) => ({
			...document,
			pages: document.pages.map((page) =>
				page.id === pageId ? moveElements(page, Object.keys(page.nodes), { x, y }) : page,
			),
		}));
	}

	/** Loses the live events for a while, though requests may still get through. */
	disconnect(): void {
		this.connection += 1;
		this.stopListening();
		this.store.actions.setConnected(false);
	}

	/** Loses the network altogether. */
	goOffline(): void {
		this.isOnline = false;
		this.disconnect();
	}

	/** Opens a connection the way `chartEvents` does: first it opens, and then the events arrive. */
	connect(): void {
		this.isOnline = true;
		if (this.hasLeft) return;
		this.stopListening();
		const connection = ++this.connection;
		this.deliver(connection, () => this.store.actions.setConnected(true));
		this.stopListening = this.options.server.listen((event) => this.receive(connection, event));
	}

	/** Goes elsewhere in the app, which leaves the store to save by itself what it still holds. */
	leave(): void {
		this.finishDragging(true);
		this.hasLeft = true;
		this.connection += 1;
		this.stopListening();
		closeWhenSaved(this.store);
	}

	finishDragging(isKept: boolean): void {
		if (!this.isDragging) return;
		this.isDragging = false;
		if (isKept) this.store.actions.commitPreview();
		else this.store.actions.cancelPreview();
	}

	problemsAgainst(stored: ChartDocument, title: string): string[] {
		const state = this.store.getState();
		const difference = firstDifference(state.document, stored);
		return [
			...(difference ? [`the chart is different: ${difference}`] : []),
			...(this.store.actions.hasUnsavedChanges() ? ['a change was never saved'] : []),
			...(state.saveState === 'saved' ? [] : [`it says ${state.saveState}`]),
			...(state.title === title ? [] : [`the title is ${state.title} instead of ${title}`]),
			...(state.readOnly ? ['it can no longer be changed'] : []),
		].map((problem) => `${this.options.name}: ${problem}`);
	}

	private latency(): number {
		const { random } = this.options;
		return 5 + random.between(0, random.chance(0.1) ? 1_500 : 150);
	}

	/** One way across the network, which fails when the server restarts or the tab goes offline. */
	private async travel(lossLikelihood: number): Promise<void> {
		const { server, random } = this.options;
		const { starts } = server;
		await wait(this.latency());
		if (!this.isOnline || starts !== server.starts || random.chance(lossLikelihood)) {
			throw unreachable();
		}
	}

	private createTransport(): EditorTransport {
		const { server } = this.options;
		return {
			send: async (batchId: Id, operations: Operation[]) => {
				await this.travel(this.network.lostRequests);
				const revision = server.apply(batchId, operations);
				await this.travel(this.network.lostAnswers);
				return revision;
			},
			fetchChart: async () => {
				await this.travel(this.network.failedFetches);
				const chart = server.fetchChart();
				await this.travel(0);
				return chart;
			},
		};
	}

	private receive(connection: number, event: ChartEvent): void {
		const arrive = (): void => this.store.actions.receive(event);
		if (!this.network.mixesUpEvents || event.type !== 'operations') {
			this.deliver(connection, arrive);
			return;
		}
		const { random } = this.options;
		const times = random.pick([0, 1, 1, 1, 1, 1, 1, 1, 2]);
		for (let time = 0; time < times; time++) {
			setTimeout(() => connection === this.connection && arrive(), this.latency() * 2);
		}
	}

	/** In order, however long each one takes. */
	private deliver(connection: number, arrive: () => void): void {
		this.lastDelivery = Math.max(this.lastDelivery + 0.01, Date.now() + this.latency());
		const arriveIfOpen = (): void => {
			if (connection === this.connection) arrive();
		};
		setTimeout(arriveIfOpen, this.lastDelivery - Date.now());
	}

	private waysToAct(): (() => void)[] {
		const { random, edits } = this.options;
		const { actions } = this.store;
		const change = (page: Page): Page => edits.editPage(page);
		const draw = (): void => actions.change(change);
		const writeNote = (): void => this.writeNote();
		return [
			...[draw, draw, draw, draw, draw],
			...[writeNote, writeNote],
			() => actions.change(change, { mergeKey: 'slider' }),
			() => actions.change(change, { keepPreview: true }),
			() => actions.changeDocument((document) => edits.editPages(document)),
			() => actions.setPage(random.pick(this.document.pages).id),
			() => actions.undo(),
			() => actions.undo(),
			() => actions.redo(),
			() => this.drag(),
			() => this.drag(),
		];
	}

	private writeNote(): void {
		this.notesWritten += 1;
		const id = `${this.options.name.replaceAll(' ', '-')}-${this.notesWritten}`;
		this.store.actions.changeDocument((document) => writeInDiary(document, id));
	}

	/** Makes a change that the server will turn down. */
	breakRule(): void {
		const shape = createNode({ shape: 'general.rectangle', notes: ForbiddenText });
		const page = this.document.pages.find(({ id }) => id !== DiaryPageId);
		this.store.actions.changeDocument((document) => ({
			...document,
			pages: document.pages.map((other) => (other.id === page?.id ? addNode(other, shape) : other)),
		}));
	}

	private drag(): void {
		const { random, edits } = this.options;
		if (this.isDragging) {
			this.finishDragging(random.chance(0.8));
			return;
		}
		const { document, pageId } = this.store.getState();
		const page = document.pages.find(({ id }) => id === pageId);
		const ids = page ? edits.someIds(page) : [];
		const by = random.point(100);
		this.isDragging = true;
		this.store.actions.preview((page) => placeInContainers(moveElements(page, ids, by), ids));
	}
}
