import { BusyError, InvalidRequestError } from '../../utils/errors.ts';
import type { PictureJob } from './job.ts';

type Picture = Uint8Array<ArrayBuffer>;

/** Who wants a picture, and how much they may ask for at once. */
export interface Asker {
	name: string;
	/** The most unfinished drawings they may have. */
	limit: number;
	/** Lets everybody else go first. */
	isPatient?: boolean;
	/** Fires when they have gone away. */
	signal?: AbortSignal | undefined;
}

interface Task {
	key: string;
	createJob: () => PictureJob;
	startedBy: string;
	isPatient: boolean;
	/** How many still want it. A waiting task that nobody wants is dropped. */
	wantedBy: number;
	picture: PromiseWithResolvers<Picture>;
	/** Called with the picture even when everybody has left by then. */
	onDrawn: ((picture: Picture) => void) | undefined;
}

export interface PictureQueueOptions {
	draw: (job: PictureJob) => Promise<Picture>;
	/** The most unfinished drawings for everybody together. */
	limit: number;
}

const retryAfterInSeconds = 5;

function tooBusy(message: string): BusyError {
	return new BusyError(
		message,
		'Too many pictures are being drawn. Try again in a few seconds.',
		retryAfterInSeconds,
		'TOO_MANY_PICTURES',
	);
}

/** Only for the log, because whoever would read the answer has gone. */
function nobodyThere(): InvalidRequestError {
	return new InvalidRequestError(
		'Whoever asked for a picture left',
		undefined,
		'REQUEST_ABANDONED',
	);
}

/** Draws in turn, once for everyone who wants the same picture, and refuses more than it can take. */
export class PictureQueue {
	/** Oldest first. The running one stays in until it is finished. */
	private readonly tasks = new Map<string, Task>();
	private running: Task | null = null;

	constructor(private readonly options: PictureQueueOptions) {}

	/** `createJob` is only called when the drawing starts, so waiting costs next to nothing. */
	async add(
		key: string,
		createJob: () => PictureJob,
		asker: Asker,
		onDrawn?: (picture: Picture) => void,
	): Promise<Picture> {
		if (asker.signal?.aborted) throw nobodyThere();
		const task = this.tasks.get(key) ?? this.createTask({ key, createJob, onDrawn }, asker);
		task.wantedBy += 1;
		this.startNext();
		return this.waitFor(task, asker.signal);
	}

	private createTask(
		wanted: Pick<Task, 'key' | 'createJob' | 'onDrawn'>,
		{ name, limit, isPatient = false }: Asker,
	): Task {
		const unfinished = [...this.tasks.values()].filter((task) => task.startedBy === name).length;
		if (unfinished >= limit) throw tooBusy(`${name} already has ${unfinished} pictures to come`);
		if (this.tasks.size >= this.options.limit) {
			throw tooBusy(`There are already ${this.tasks.size} pictures to draw`);
		}
		const picture = Promise.withResolvers<Picture>();
		picture.promise.catch(() => undefined);
		const task: Task = { ...wanted, startedBy: name, isPatient, wantedBy: 0, picture };
		this.tasks.set(task.key, task);
		return task;
	}

	private async waitFor(task: Task, signal: AbortSignal | undefined): Promise<Picture> {
		if (!signal) return task.picture.promise;
		const left = Promise.withResolvers<never>();
		const leave = (): void => {
			task.wantedBy -= 1;
			// One that is being drawn already is worth finishing, because it can be kept.
			if (task.wantedBy === 0 && task !== this.running) this.tasks.delete(task.key);
			left.reject(nobodyThere());
		};
		signal.addEventListener('abort', leave, { once: true });
		try {
			return await Promise.race([task.picture.promise, left.promise]);
		} finally {
			signal.removeEventListener('abort', leave);
		}
	}

	private startNext(): void {
		if (this.running) return;
		const waiting = [...this.tasks.values()];
		const task = waiting.find(({ isPatient }) => !isPatient) ?? waiting[0];
		if (!task) return;
		this.running = task;
		void this.run(task).finally(() => {
			this.running = null;
			this.tasks.delete(task.key);
			this.startNext();
		});
	}

	private async run({ createJob, picture, onDrawn }: Task): Promise<void> {
		try {
			const drawn = await this.options.draw(createJob());
			onDrawn?.(drawn);
			picture.resolve(drawn);
		} catch (error) {
			picture.reject(error);
		}
	}
}
