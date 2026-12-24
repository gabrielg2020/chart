import type { Worker } from 'node:worker_threads';
import { InvalidRequestError, ServiceError } from '../../utils/errors.ts';
import { startWorker } from '../../utils/startWorker.ts';
import type { AssetPaths } from '../render.ts';
import type { JobAnswer, PictureJob } from './job.ts';

export interface PictureWorkerOptions {
	assets: AssetPaths;
	/** A drawing that takes longer than this is given up on. */
	timeLimitInMs?: number;
	/** The thread is ended after this long with nothing to draw, to give its memory back. */
	idleLimitInMs?: number;
}

function startThread(assets: AssetPaths): Worker {
	return startWorker('pictureWorker', {
		workerData: assets,
		// Little room for new objects, or a drawing leaves 130 MB of litter before it is swept up.
		resourceLimits: { maxOldGenerationSizeMb: 512, maxYoungGenerationSizeMb: 8 },
	});
}

function drawingFailed(message: string): ServiceError {
	return new ServiceError(message, 'DRAWING_FAILED', 500, 'That page could not be drawn.');
}

/** Draws one thing at a time on a thread of its own, so the server keeps answering meanwhile. */
export class PictureWorker {
	private thread: Worker | null = null;
	private idleTimer: NodeJS.Timeout | undefined;
	private isClosed = false;
	private readonly assets: AssetPaths;
	private readonly timeLimitInMs: number;
	private readonly idleLimitInMs: number;

	constructor({ assets, timeLimitInMs = 30_000, idleLimitInMs = 300_000 }: PictureWorkerOptions) {
		this.assets = assets;
		this.timeLimitInMs = timeLimitInMs;
		this.idleLimitInMs = idleLimitInMs;
	}

	async draw(job: PictureJob): Promise<Uint8Array<ArrayBuffer>> {
		if (this.isClosed) throw drawingFailed('The server is stopping');
		const answer = await this.send(job);
		if (answer.ok) return answer.body;
		if (answer.refusal) {
			const { code, userMessage } = answer.refusal;
			throw new InvalidRequestError(answer.message, userMessage, code);
		}
		throw drawingFailed(`Could not draw a page: ${answer.message}`);
	}

	/** Gives up on whatever is being drawn, and draws nothing more. */
	async close(): Promise<void> {
		this.isClosed = true;
		await this.endThread();
	}

	private send(job: PictureJob): Promise<JobAnswer> {
		clearTimeout(this.idleTimer);
		const thread = this.openThread();
		return new Promise((resolve, reject) => {
			const finish = (): void => {
				clearTimeout(timer);
				thread.off('message', onAnswer).off('error', onError).off('exit', onExit);
				thread.unref();
			};
			const giveUp = (message: string): void => {
				finish();
				this.discard(thread);
				reject(drawingFailed(message));
			};
			const onAnswer = (answer: JobAnswer): void => {
				finish();
				this.idleTimer = setTimeout(() => void this.endThread(), this.idleLimitInMs).unref();
				resolve(answer);
			};
			const onError = (error: unknown): void => giveUp(`The drawing thread failed: ${error}`);
			const onExit = (): void => giveUp('The drawing thread ended');
			const timer = setTimeout(
				() => giveUp(`Gave up on a drawing after ${this.timeLimitInMs} ms`),
				this.timeLimitInMs,
			);
			thread.ref();
			thread.on('message', onAnswer).on('error', onError).on('exit', onExit);
			thread.postMessage(job);
		});
	}

	private openThread(): Worker {
		if (this.thread) return this.thread;
		const thread = startThread(this.assets);
		// Between drawings nobody else is listening, and an unheard error would end the server.
		thread.on('error', () => this.discard(thread));
		this.thread = thread;
		return thread;
	}

	private async endThread(): Promise<void> {
		clearTimeout(this.idleTimer);
		const thread = this.thread;
		this.thread = null;
		await thread?.terminate();
	}

	private discard(thread: Worker): void {
		if (this.thread === thread) this.thread = null;
		void thread.terminate();
	}
}
