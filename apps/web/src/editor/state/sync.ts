import type { Chart, ChartEvent } from '@chart/contract';
import {
	applyOperations,
	type ChartDocument,
	type Id,
	newId,
	type Operation,
} from '@chart/diagram';

export type SaveState =
	| 'saved'
	| 'saving'
	/** Cannot reach the server. Changes are kept and sent when it comes back. */
	| 'offline';

/** How an open chart reaches the server. Swapped for a fake in tests. */
export interface EditorTransport {
	/** Resolves with the revision that holds the batch. Rejects with RefusedChangeError if refused. */
	send(batchId: Id, operations: Operation[]): Promise<number>;
	fetchChart(): Promise<Chart>;
}

/** The server understood the change and will never accept it, so there is no point resending. */
export class RefusedChangeError extends Error {
	readonly code = 'CHANGE_REFUSED';
	constructor(
		message: string,
		public readonly userMessage: string,
	) {
		super(message);
		this.name = 'RefusedChangeError';
	}
}

export interface ChartSyncOptions {
	chart: Chart;
	transport: EditorTransport;
	/** After anything that may alter the document or the save state, apart from `add`. */
	onChange(): void;
	/** `wentBack` is true when the server now holds an older chart than it did before. */
	onFetched(chart: Chart, wentBack: boolean): void;
	/** A change was turned down, and has been taken out of the document. */
	onRefused(userMessage: string): void;
}

interface Batch {
	id: Id;
	operations: Operation[];
	/** Known once the server has answered. */
	revision: number | null;
	/** Has to be sent, for the first time or again. */
	isWaiting: boolean;
	/** The server may hold it from now on, answer or no answer, so it can only be sent as it was. */
	isSent: boolean;
	/** The batches folded into this one. */
	parts: Batch[];
	/** Was part of a refused batch, so it has to prove itself alone. */
	isAlone: boolean;
}

/** A batch on its way to the server. */
interface Sending {
	batchId: Id;
	/** Settles once it is known whether the server has the batch, or that no answer will come. */
	isDecided: Promise<void>;
	decide(): void;
}

type OperationsEvent = Extract<ChartEvent, { type: 'operations' }>;

const retryDelaysInMs = [500, 1_000, 2_000, 5_000, 10_000];
/** An answer is normally followed at once by the event for the same batch. */
const eventDueInMs = 4_000;
/** Well inside what the server takes, so that a long time offline is sent in several batches. */
const foldLimits = { operations: 5_000, characters: 1_000_000 };

function delayAfter(attempts: number): number {
	return retryDelaysInMs[Math.min(attempts, retryDelaysInMs.length - 1)] as number;
}

/** Keeps one open chart the same as the server's while both sides change it. */
export class ChartSync {
	readonly #options: ChartSyncOptions;
	/** The chart as the server last described it. */
	#saved: ChartDocument;
	#revision: number;
	/** Changes made here that the server's copy does not include yet, oldest first. */
	#batches: Batch[] = [];
	#document: ChartDocument;
	/** The revision the server says it has, until the copy here is known to match it. */
	#expected: number | null = null;
	#isConnected = true;
	#mayHaveMissedEvents = false;
	/** From a new connection until the chart is fetched, when the server may have gone back. */
	#isInDoubt = false;
	/** Events that cannot be applied until the chart has been fetched. */
	#heldEvents: OperationsEvent[] = [];
	#isSending = false;
	#sending: Sending | null = null;
	#isFetching = false;
	#isStopped = false;
	#failures = 0;
	#fetchesInARow = 0;
	#sendTimer: ReturnType<typeof setTimeout> | undefined;
	#fetchTimer: ReturnType<typeof setTimeout> | undefined;
	#eventTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(options: ChartSyncOptions) {
		this.#options = options;
		this.#saved = options.chart.document;
		this.#document = options.chart.document;
		this.#revision = options.chart.revision;
	}

	/** The server's copy with every change made here on top. */
	get document(): ChartDocument {
		return this.#document;
	}

	get saveState(): SaveState {
		if (!this.#isConnected || this.#failures > 0) return 'offline';
		return this.#batches.length === 0 ? 'saved' : 'saving';
	}

	/** True while anything has not reached the server. */
	get hasUnsavedChanges(): boolean {
		return this.#batches.some((batch) => batch.revision === null);
	}

	/** Takes a change made here. `next` is the document with the operations applied. */
	add(operations: Operation[], next: ChartDocument): void {
		this.#batches.push(newBatch(operations));
		this.#document = next;
		void this.#sendWaiting();
	}

	/** Returns true when the event brought something that was not made here. */
	receive(event: OperationsEvent): boolean {
		if (event.batchId === this.#sending?.batchId) this.#sending.decide();
		if (!this.#isInDoubt && event.revision <= this.#revision) {
			this.#confirm(event.batchId);
			return false;
		}
		if (this.#isInDoubt || event.revision > this.#revision + 1) {
			this.#heldEvents.push(event);
			this.#expect(event.revision);
			return false;
		}
		const isMine = this.#batches.some((batch) => batch.id === event.batchId);
		this.#saved = applyOperations(this.#saved, event.operations);
		this.#revision = event.revision;
		this.#failures = 0;
		this.#confirm(event.batchId);
		return !isMine;
	}

	/** The server's copy here includes this batch, so it must not be put on top once more. */
	#confirm(batchId: Id): void {
		this.#batches = this.#batches.filter((batch) => batch.id !== batchId);
		this.#settle();
	}

	/** The server says which revision it has at the start of every connection. */
	start(revision: number): void {
		if (revision !== this.#revision || this.#mayHaveMissedEvents) {
			this.#mayHaveMissedEvents = false;
			this.#isInDoubt = true;
			this.#expected = revision;
			void this.#catchUp();
		}
		this.setConnected(true);
	}

	setConnected(isConnected: boolean): void {
		this.#isConnected = isConnected;
		if (isConnected) {
			this.#failures = 0;
			void this.#sendWaiting();
		} else {
			this.#mayHaveMissedEvents = true;
			this.#heldEvents = [];
			// The server may go back before anybody hears from it again, so these are sent once more. It
			// knows them by their ids if it did not, and gets them in the right order if it did.
			for (const batch of this.#batches) batch.isWaiting = true;
		}
	}

	stop(): void {
		this.#isStopped = true;
		clearTimeout(this.#sendTimer);
		clearTimeout(this.#fetchTimer);
		clearTimeout(this.#eventTimer);
	}

	/** Moves what the server has answered for into its copy, then puts the rest back on top. */
	#settle(): void {
		for (let batch = this.#batches[0]; batch && !this.#isInDoubt; batch = this.#batches[0]) {
			if (batch.revision === null || batch.revision > this.#revision + 1) break;
			if (batch.revision === this.#revision + 1) {
				this.#saved = applyOperations(this.#saved, batch.operations);
				this.#revision = batch.revision;
			}
			this.#batches.shift();
		}
		this.#document = this.#batches.reduce(
			(document, batch) => applyOperations(document, batch.operations),
			this.#saved,
		);
	}

	/** Sends one batch at a time, oldest first. */
	async #sendWaiting(): Promise<void> {
		if (this.#isSending || this.#isStopped) return;
		clearTimeout(this.#sendTimer);
		this.#isSending = true;
		let batch = this.#nextBatch();
		while (batch && (await this.#send(batch))) batch = this.#nextBatch();
		this.#isSending = false;
	}

	/** Folds the changes that queued up meanwhile into one batch, unless they have been sent before. */
	#nextBatch(): Batch | undefined {
		const start = this.#batches.findIndex((batch) => batch.isWaiting);
		const first = this.#batches[start];
		if (!first || first.isSent || first.isAlone) return first;
		let end = start;
		let operations = 0;
		let characters = 0;
		for (const batch of this.#batches.slice(start)) {
			operations += batch.operations.length;
			characters += JSON.stringify(batch.operations).length;
			const fits = operations <= foldLimits.operations && characters <= foldLimits.characters;
			if (batch.isAlone || (batch !== first && !fits)) break;
			end += 1;
		}
		if (end - start === 1) return first;
		const parts = this.#batches.slice(start, end);
		const folded = newBatch(parts.flatMap((part) => part.operations));
		folded.parts = parts;
		this.#batches.splice(start, parts.length, folded);
		return folded;
	}

	/** Resolves with false when sending the next one has to wait. */
	async #send(batch: Batch): Promise<boolean> {
		batch.isSent = true;
		const sending = newSending(batch.id);
		this.#sending = sending;
		try {
			batch.revision = await this.#options.transport.send(batch.id, batch.operations);
			sending.decide();
		} catch (error) {
			sending.decide();
			if (this.#isStopped) return false;
			// Only the answer was lost: the event for the batch has already arrived.
			if (!this.#batches.includes(batch)) return true;
			if (error instanceof RefusedChangeError) {
				this.#takeOut(batch, error);
				return true;
			}
			this.#failures += 1;
			this.#sendTimer = setTimeout(() => void this.#sendWaiting(), delayAfter(this.#failures));
			this.#options.onChange();
			return false;
		}
		if (this.#isStopped) return false;
		batch.isWaiting = false;
		this.#failures = 0;
		this.#settle();
		if (this.#batches.includes(batch)) this.#awaitEvent(batch);
		this.#options.onChange();
		return true;
	}

	#awaitEvent(batch: Batch): void {
		clearTimeout(this.#eventTimer);
		this.#eventTimer = setTimeout(() => {
			if (batch.revision !== null && this.#batches.includes(batch)) this.#expect(batch.revision);
		}, eventDueInMs);
	}

	/** One bad change must not take the others that were folded in with it. */
	#takeOut(batch: Batch, refusal: RefusedChangeError): void {
		const parts = batch.parts.map((part) => ({ ...part, isAlone: true }));
		this.#batches.splice(this.#batches.indexOf(batch), 1, ...parts);
		if (parts.length > 0) return;
		this.#settle();
		this.#options.onRefused(refusal.userMessage);
		this.#expect(this.#revision);
	}

	#expect(revision: number): void {
		this.#expected = Math.max(this.#expected ?? 0, revision);
		void this.#catchUp();
	}

	/** Fetches the chart again and again until the copy here is as new as the server said it would be. */
	async #catchUp(): Promise<void> {
		if (this.#expected === null || this.#isFetching || this.#isStopped) return;
		clearTimeout(this.#fetchTimer);
		this.#isFetching = true;
		const newestKnown = Math.max(
			this.#revision,
			...this.#batches.map((batch) => batch.revision ?? 0),
		);
		const latest = await this.#options.transport.fetchChart().catch(() => null);
		// The chart may have the batch that is being sent, which must then not be put on top once more.
		if (latest) await this.#sending?.isDecided;
		this.#isFetching = false;
		if (this.#isStopped) return;
		if (latest) {
			this.#failures = 0;
			this.#adopt(latest, latest.revision < newestKnown);
		} else {
			this.#failures += 1;
		}
		if (this.#expected === null) {
			this.#fetchesInARow = 0;
		} else {
			this.#fetchTimer = setTimeout(() => void this.#catchUp(), delayAfter(this.#fetchesInARow));
			this.#fetchesInARow += 1;
		}
		this.#options.onChange();
	}

	/**
	 * The server only goes back when its database was replaced with an older copy. What was sent since
	 * that copy is sent again, and the server knows a batch it already has by its id.
	 */
	#adopt(latest: Chart, wentBack: boolean): void {
		if (this.#isInDoubt || latest.revision >= this.#revision) {
			this.#isInDoubt = false;
			this.#saved = latest.document;
			this.#revision = latest.revision;
			if (wentBack) this.#forgetAnswers();
			this.#settle();
			this.#options.onFetched(latest, wentBack);
			this.#receiveHeld();
			void this.#sendWaiting();
		}
		if (this.#expected !== null && this.#revision >= this.#expected) this.#expected = null;
	}

	#forgetAnswers(): void {
		for (const batch of this.#batches) {
			batch.revision = null;
			batch.isWaiting = true;
		}
	}

	#receiveHeld(): void {
		const events = this.#heldEvents.sort((a, b) => a.revision - b.revision);
		this.#heldEvents = [];
		for (const event of events) this.receive(event);
	}
}

function newSending(batchId: Id): Sending {
	let decide = (): void => undefined;
	const isDecided = new Promise<void>((resolve) => {
		decide = resolve;
	});
	return { batchId, isDecided, decide };
}

function newBatch(operations: Operation[]): Batch {
	return {
		id: newId(),
		operations,
		revision: null,
		isWaiting: true,
		isSent: false,
		parts: [],
		isAlone: false,
	};
}
