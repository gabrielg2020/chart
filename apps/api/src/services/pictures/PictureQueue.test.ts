import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BusyError } from '../../utils/errors.ts';
import type { PictureJob } from './job.ts';
import { type Asker, PictureQueue } from './PictureQueue.ts';

type Picture = Uint8Array<ArrayBuffer>;

const anna: Asker = { name: 'anna', limit: 2 };
const ben: Asker = { name: 'ben', limit: 2 };

let drawn: string[];
let finishDrawing: () => void;
let queue: PictureQueue;

beforeEach(() => {
	drawn = [];
	const draw = (job: PictureJob): Promise<Picture> => {
		drawn.push(job.page);
		const drawing = Promise.withResolvers<Picture>();
		finishDrawing = () => drawing.resolve(new TextEncoder().encode(job.page));
		return drawing.promise;
	};
	queue = new PictureQueue({ draw, limit: 3 });
});

function ask(page: string, asker: Asker): Promise<string> {
	const picture = queue.add(page, () => ({ kind: 'mermaid', page }), asker);
	const text = picture.then((bytes) => new TextDecoder().decode(bytes));
	text.catch(() => undefined);
	return text;
}

async function finishNext(page: string): Promise<void> {
	await vi.waitFor(() => expect(drawn.at(-1)).toBe(page));
	finishDrawing();
}

describe('PictureQueue', () => {
	it('draws one at a time, in the order they were asked for', async () => {
		const answers = [ask('one', anna), ask('two', ben), ask('three', anna)];
		expect(drawn).toEqual(['one']);
		for (const page of ['one', 'two', 'three']) await finishNext(page);
		expect(await Promise.all(answers)).toEqual(['one', 'two', 'three']);
	});

	it('draws once for everyone who asks for the same picture', async () => {
		const answers = [ask('one', anna), ask('one', ben), ask('one', ben), ask('one', ben)];
		await finishNext('one');
		expect(await Promise.all(answers)).toEqual(['one', 'one', 'one', 'one']);
		expect(drawn).toEqual(['one']);
	});

	it('says when to come back once somebody, or everybody together, has asked for enough', async () => {
		const first = ask('one', anna);
		void ask('two', anna);
		await expect(ask('three', anna)).rejects.toMatchObject({
			status: 503,
			code: 'TOO_MANY_PICTURES',
			retryAfterInSeconds: 5,
		});
		void ask('four', ben);
		await expect(ask('five', ben)).rejects.toBeInstanceOf(BusyError);

		await finishNext('one');
		await first;
		await vi.waitFor(() => expect(drawn).toContain('two'));
		void ask('five', ben);
		for (const page of ['two', 'four', 'five']) await finishNext(page);
	});

	it('draws for somebody patient after everybody else', async () => {
		void ask('one', ben);
		void ask('two', { ...anna, isPatient: true });
		void ask('three', ben);
		for (const page of ['one', 'three', 'two']) await finishNext(page);
		expect(drawn).toEqual(['one', 'three', 'two']);
	});

	it('drops what nobody is waiting for any more, and makes room for others', async () => {
		const visitor = new AbortController();
		const leaving = { ...anna, signal: visitor.signal };
		const answers = [ask('one', leaving), ask('two', leaving)];
		const kept = ask('three', ben);
		visitor.abort();
		const settled = await Promise.allSettled(answers);
		expect(settled.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
		void ask('four', anna);
		for (const page of ['one', 'three', 'four']) await finishNext(page);
		expect(await kept).toBe('three');
		expect(drawn).toEqual(['one', 'three', 'four']);
	});

	it('still draws for the others when one of them leaves', async () => {
		const visitor = new AbortController();
		void ask('one', ben);
		const left = ask('two', { ...anna, signal: visitor.signal });
		const stayed = ask('two', ben);
		visitor.abort();
		await expect(left).rejects.toThrow('left');
		await finishNext('one');
		await finishNext('two');
		expect(await stayed).toBe('two');
	});

	it('does nothing for somebody who has already gone', async () => {
		await expect(ask('one', { ...anna, signal: AbortSignal.abort() })).rejects.toThrow('left');
		expect(drawn).toEqual([]);
	});
});
