import type { Worker } from 'node:worker_threads';
import type { Page } from '@chart/diagram';
import { startWorker } from '../../utils/startWorker.ts';
import { LayoutError, LayoutTimeoutError } from './errors.ts';
import type { LayoutAnswer, LayoutJob } from './job.ts';

export interface LayoutWorkerOptions {
	/** A page that takes longer than this is given up on. */
	timeLimitInMs?: number;
	/** The thread is ended after this long with nothing to arrange, to give its memory back. */
	idleLimitInMs?: number;
}

const mostMemoryInMb = 1_024;

/**
 * Arranges one page at a time on a thread of its own. Neither ELK nor the router can be interrupted
 * from inside, so whatever they do, this is what lets the server go on answering and stop them.
 */
export class LayoutWorker {
	private thread: Worker | null = null;
	private idleTimer: NodeJS.Timeout | undefined;
	private lastInLine: Promise<unknown> = Promise.resolve();
	private readonly timeLimitInMs: number;
	private readonly idleLimitInMs: number;

	constructor({ timeLimitInMs = 15_000, idleLimitInMs = 300_000 }: LayoutWorkerOptions = {}) {
		this.timeLimitInMs = timeLimitInMs;
		this.idleLimitInMs = idleLimitInMs;
	}

	/** Gives back the same page when there was nothing to change. */
	async arrange(job: LayoutJob): Promise<Page> {
		const answered = this.lastInLine.then(() => this.send(job));
		this.lastInLine = answered.catch(() => undefined);
		const answer = await answered;
		if (!answer.ok) throw new LayoutError(answer.message);
		return answer.page ?? job.page;
	}

	private send(job: LayoutJob): Promise<LayoutAnswer> {
		clearTimeout(this.idleTimer);
		const thread = this.openThread();
		return new Promise((resolve, reject) => {
			const finish = (): void => {
				clearTimeout(timer);
				thread.off('message', onAnswer).off('error', onError).off('exit', onExit);
				thread.unref();
			};
			const giveUp = (error: LayoutError): void => {
				finish();
				this.discard(thread);
				reject(error);
			};
			const onAnswer = (answer: LayoutAnswer): void => {
				finish();
				this.idleTimer = setTimeout(() => this.discard(thread), this.idleLimitInMs).unref();
				resolve(answer);
			};
			const onError = (error: Error): void => {
				const message = `The layout thread failed: ${error.message}`;
				const isOutOfMemory = 'code' in error && error.code === 'ERR_WORKER_OUT_OF_MEMORY';
				giveUp(isOutOfMemory ? new LayoutTimeoutError(message) : new LayoutError(message));
			};
			const onExit = (): void => giveUp(new LayoutError('The layout thread ended'));
			const timer = setTimeout(
				() => giveUp(new LayoutTimeoutError(`Gave up on a page after ${this.timeLimitInMs} ms`)),
				this.timeLimitInMs,
			);
			thread.ref();
			thread.on('message', onAnswer).on('error', onError).on('exit', onExit);
			thread.postMessage(job);
		});
	}

	private openThread(): Worker {
		if (this.thread) return this.thread;
		const thread = startWorker('layoutWorker', {
			resourceLimits: { maxOldGenerationSizeMb: mostMemoryInMb },
		});
		// Between pages nobody else is listening, and an unheard error would end the server.
		thread.on('error', () => this.discard(thread));
		this.thread = thread;
		return thread;
	}

	private discard(thread: Worker): void {
		if (this.thread === thread) this.thread = null;
		void thread.terminate();
	}
}
