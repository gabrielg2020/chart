import type { Actor, Chart, ChartEvent } from '@chart/contract';
import {
	applyOperations,
	type ChartDocument,
	diffDocuments,
	type Id,
	type Operation,
	type Page,
} from '@chart/diagram';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { ChartSync, type EditorTransport, type SaveState } from './sync.ts';

export type Tool = 'select' | 'pan' | 'line';

export interface TextEditing {
	id: Id;
	/** Replaces the current text, for when typing starts the edit. */
	startWith?: string;
}

export interface AgentActivity {
	actor: Actor;
	/** Shapes and lines it has touched since it started. */
	count: number;
	at: number;
}

export interface EditorState {
	chartId: Id;
	title: string;
	folder: string | null;
	readOnly: boolean;
	/** What is on screen: saved changes, unsent ones, and any drag in progress. */
	document: ChartDocument;
	pageId: Id;
	/** Ids of selected shapes and lines on the current page. */
	selection: ReadonlySet<Id>;
	editingText: TextEditing | null;
	tool: Tool;
	canUndo: boolean;
	canRedo: boolean;
	saveState: SaveState;
	/** Things an agent has just changed, to be marked for a moment. */
	highlights: ReadonlySet<Id>;
	agentActivity: AgentActivity | null;
	/** True once the chart has been moved to the bin somewhere else. */
	deletedElsewhere: boolean;
	/** Plain English, shown until dismissed. */
	problem: string | null;
}

export type PageChange = (page: Page) => Page;

export interface ChangeOptions {
	/** Changes with the same key in quick succession undo as one, such as dragging a slider. */
	mergeKey?: string;
	/** Selection after the change. Kept as it is when left out. */
	select?: Iterable<Id>;
	/** For changes that arrive while someone is busy, so that their typing or dragging goes on. */
	keepPreview?: boolean;
}

export interface EditorActions {
	/** Makes a change to the current page, saves it and adds one undo step. */
	change(change: PageChange, options?: ChangeOptions): void;
	/** Same for the whole document, for adding, renaming, moving and removing pages. */
	changeDocument(change: (document: ChartDocument) => ChartDocument, options?: ChangeOptions): void;
	/** Shows a change without saving it. Call again on each pointer move with the whole change. */
	preview(change: PageChange): void;
	commitPreview(options?: ChangeOptions): void;
	cancelPreview(): void;
	undo(): void;
	redo(): void;
	select(ids: Iterable<Id>): void;
	toggleSelected(ids: Iterable<Id>): void;
	setPage(pageId: Id): void;
	setTool(tool: Tool): void;
	startTextEdit(id: Id, startWith?: string): void;
	endTextEdit(): void;
	setDetails(details: { title: string; folder: string | null }): void;
	showProblem(problem: string | null): void;
	/** Feeds in one event from the server. */
	receive(event: ChartEvent): void;
	setConnected(connected: boolean): void;
	/** True while anything has not reached the server. */
	hasUnsavedChanges(): boolean;
	dispose(): void;
}

export interface EditorStore extends StoreApi<EditorState> {
	actions: EditorActions;
}

interface HistoryEntry {
	operations: Operation[];
	pageId: Id;
	selection: ReadonlySet<Id>;
	mergeKey: string | undefined;
	at: number;
}

const mergeWindowInMs = 1_000;
const historyLimit = 200;
const highlightInMs = 3_500;
const agentQuietAfterInMs = 20_000;

function pageOf(document: ChartDocument, pageId: Id): Page {
	return document.pages.find((page) => page.id === pageId) ?? (document.pages[0] as Page);
}

function changePage(document: ChartDocument, pageId: Id, change: PageChange): ChartDocument {
	const page = pageOf(document, pageId);
	const next = change(page);
	if (next === page) return document;
	return { ...document, pages: document.pages.map((other) => (other === page ? next : other)) };
}

function touchedIds(operations: readonly Operation[]): Set<Id> {
	const ids = new Set<Id>();
	for (const operation of operations) {
		if (operation.type === 'putNode') ids.add(operation.node.id);
		else if (operation.type === 'putEdge') ids.add(operation.edge.id);
		else if (operation.type === 'patchNode' || operation.type === 'patchEdge')
			ids.add(operation.id);
	}
	return ids;
}

export function createEditorStore(
	chart: Chart,
	transport: EditorTransport,
	options: { readOnly?: boolean; pageId?: Id } = {},
): EditorStore {
	const store = createStore<EditorState>(() => ({
		chartId: chart.id,
		title: chart.title,
		folder: chart.folder,
		readOnly: options.readOnly ?? false,
		document: chart.document,
		pageId: pageOf(chart.document, options.pageId ?? '').id,
		selection: new Set(),
		editingText: null,
		tool: 'select',
		canUndo: false,
		canRedo: false,
		saveState: 'saved',
		highlights: new Set(),
		agentActivity: null,
		deletedElsewhere: false,
		problem: null,
	}));

	/** News about the chart itself since it was last asked for, which the answer may not know yet. */
	let heardSinceAsking: Partial<EditorState> = {};

	const sync = new ChartSync({
		chart,
		transport: {
			send: (batchId, operations) => transport.send(batchId, operations),
			fetchChart() {
				heardSinceAsking = {};
				return transport.fetchChart();
			},
		},
		onChange: () => redraw(),
		onFetched(latest, wentBack) {
			const isGone = latest.deletedAt !== null;
			redraw({
				title: latest.title,
				folder: latest.folder,
				deletedElsewhere: isGone,
				readOnly: isGone || (options.readOnly ?? false),
				...(wentBack && {
					problem:
						'The server went back to an older copy of this chart, so newer changes are gone.',
				}),
				...heardSinceAsking,
			});
		},
		onRefused(problem) {
			undoStack = [];
			redoStack = [];
			redraw({ problem });
		},
	});
	let previewing: PageChange | null = null;
	let undoStack: HistoryEntry[] = [];
	let redoStack: HistoryEntry[] = [];
	let highlightTimer: ReturnType<typeof setTimeout> | undefined;

	function redraw(extra: Partial<EditorState> = {}): void {
		const state = { ...store.getState(), ...extra };
		const document = previewing
			? changePage(sync.document, state.pageId, previewing)
			: sync.document;
		const page = pageOf(document, state.pageId);
		const exists = (id: Id): boolean => id in page.nodes || id in page.edges;
		const selection = [...state.selection].every(exists)
			? state.selection
			: new Set([...state.selection].filter(exists));
		store.setState({
			...extra,
			document,
			pageId: page.id,
			selection,
			editingText: state.editingText && exists(state.editingText.id) ? state.editingText : null,
			canUndo: undoStack.length > 0,
			canRedo: redoStack.length > 0,
			saveState: sync.saveState,
		});
	}

	function commit(next: ChartDocument, extra: Partial<EditorState> = {}): Operation[] | null {
		const operations = diffDocuments(sync.document, next);
		if (operations.length === 0) {
			redraw(extra);
			return null;
		}
		const inverse = diffDocuments(next, sync.document);
		sync.add(operations, next);
		redraw(extra);
		return inverse;
	}

	function commitWithHistory(next: ChartDocument, change: ChangeOptions = {}): void {
		const { pageId, selection, readOnly } = store.getState();
		if (readOnly) {
			redraw();
			return;
		}
		const extra = change.select ? { selection: new Set(change.select) } : {};
		const before = undoStack;
		const inverse = commit(next, extra);
		if (!inverse) return;
		const now = Date.now();
		const last = before.at(-1);
		redoStack = [];
		if (
			last &&
			change.mergeKey !== undefined &&
			last.mergeKey === change.mergeKey &&
			now - last.at < mergeWindowInMs
		) {
			undoStack = [
				...before.slice(0, -1),
				{ ...last, operations: [...inverse, ...last.operations], at: now },
			];
		} else {
			undoStack = [
				...before.slice(-(historyLimit - 1)),
				{ operations: inverse, pageId, selection, mergeKey: change.mergeKey, at: now },
			];
		}
		redraw();
	}

	function stepHistory(direction: 'undo' | 'redo'): void {
		const stack = direction === 'undo' ? undoStack : redoStack;
		const entry = stack.at(-1);
		if (!entry || store.getState().readOnly) return;
		previewing = null;
		const { pageId, selection } = store.getState();
		if (direction === 'undo') undoStack = stack.slice(0, -1);
		else redoStack = stack.slice(0, -1);
		const inverse = commit(applyOperations(sync.document, entry.operations), {
			pageId: entry.pageId,
			selection: entry.selection,
			editingText: null,
		});
		if (inverse) {
			const opposite = { operations: inverse, pageId, selection, mergeKey: undefined, at: 0 };
			if (direction === 'undo') redoStack = [...redoStack, opposite];
			else undoStack = [...undoStack, opposite];
		}
		redraw();
	}

	function noteAgent(actor: Actor, operations: readonly Operation[]): Partial<EditorState> {
		const ids = touchedIds(operations);
		const now = Date.now();
		const { agentActivity, highlights } = store.getState();
		const continuing =
			agentActivity?.actor.name === actor.name && now - agentActivity.at < agentQuietAfterInMs;
		clearTimeout(highlightTimer);
		highlightTimer = setTimeout(() => store.setState({ highlights: new Set() }), highlightInMs);
		return {
			highlights: new Set([...highlights, ...ids]),
			agentActivity: {
				actor,
				count: (continuing ? agentActivity.count : 0) + ids.size,
				at: now,
			},
		};
	}

	function hear(news: Partial<EditorState>): void {
		heardSinceAsking = { ...heardSinceAsking, ...news };
		store.setState(news);
	}

	function receiveOperations(event: Extract<ChartEvent, { type: 'operations' }>): void {
		const isNews = sync.receive(event);
		redraw(isNews && event.actor.kind === 'agent' ? noteAgent(event.actor, event.operations) : {});
	}

	const actions: EditorActions = {
		change(change, changeOptions) {
			const { pageId } = store.getState();
			actions.changeDocument((document) => changePage(document, pageId, change), changeOptions);
		},
		changeDocument(change, changeOptions) {
			if (!changeOptions?.keepPreview) previewing = null;
			commitWithHistory(change(sync.document), changeOptions);
		},
		preview(change) {
			if (store.getState().readOnly) return;
			previewing = change;
			redraw();
		},
		commitPreview(changeOptions) {
			if (!previewing) return;
			const change = previewing;
			previewing = null;
			commitWithHistory(changePage(sync.document, store.getState().pageId, change), changeOptions);
		},
		cancelPreview() {
			if (!previewing) return;
			previewing = null;
			redraw();
		},
		undo: () => stepHistory('undo'),
		redo: () => stepHistory('redo'),
		select: (ids) => redraw({ selection: new Set(ids) }),
		toggleSelected(ids) {
			const selection = new Set(store.getState().selection);
			for (const id of ids) {
				if (!selection.delete(id)) selection.add(id);
			}
			redraw({ selection });
		},
		setPage(pageId) {
			previewing = null;
			redraw({ pageId, selection: new Set(), editingText: null });
		},
		setTool: (tool) => store.setState({ tool }),
		startTextEdit(id, startWith) {
			if (store.getState().readOnly) return;
			redraw({
				selection: new Set([id]),
				editingText: startWith === undefined ? { id } : { id, startWith },
			});
		},
		endTextEdit: () => store.setState({ editingText: null }),
		setDetails: (details) => store.setState(details),
		showProblem: (problem) => store.setState({ problem }),
		receive(event) {
			switch (event.type) {
				case 'ready':
					sync.start(event.revision);
					redraw();
					break;
				case 'operations':
					receiveOperations(event);
					break;
				case 'details':
					hear({ title: event.title, folder: event.folder });
					break;
				case 'deleted':
					hear({ deletedElsewhere: true, readOnly: true });
					break;
				case 'restored':
					store.setState({ deletedElsewhere: false, readOnly: options.readOnly ?? false });
					sync.setConnected(true);
					break;
			}
		},
		setConnected(connected) {
			sync.setConnected(connected);
			redraw();
		},
		hasUnsavedChanges: () => sync.hasUnsavedChanges,
		dispose() {
			sync.stop();
			clearTimeout(highlightTimer);
		},
	};

	return Object.assign(store, { actions });
}
