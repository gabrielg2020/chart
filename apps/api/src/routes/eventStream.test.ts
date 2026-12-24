import type { ChartEvent } from '@chart/contract';
import { SSEStreamingApi } from 'hono/streaming';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type EventStreamOptions, sendChartEvents } from './eventStream.ts';

const heartbeatInMs = 20_000;

function detailsEvent(title: string): ChartEvent {
	return { type: 'details', title, folder: null };
}

function openStream(options: Partial<EventStreamOptions> = {}) {
	const { readable, writable } = new TransformStream();
	const stream = new SSEStreamingApi(writable, readable);
	const reader = stream.responseReadable.getReader();
	let tell: (event: ChartEvent) => void = () => {};
	const close = vi.fn();
	const finished = sendChartEvents(stream, {
		open: (listener) => {
			tell = listener;
			return { revision: 7, close };
		},
		isStillAllowed: () => true,
		heartbeatInMs,
		...options,
	});
	const read = async (): Promise<string> => {
		const { value } = await reader.read();
		return new TextDecoder().decode(value as Uint8Array);
	};
	return { stream, reader, finished, close, read, tell: (event: ChartEvent) => tell(event) };
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('sendChartEvents', () => {
	it('says it is ready before anything else, even when a change arrives first', async () => {
		const { tell, read, stream } = openStream();
		tell(detailsEvent('one'));
		tell(detailsEvent('two'));
		expect(await read()).toBe('data: {"type":"ready","revision":7}\n\n');
		expect(await read()).toContain('"one"');
		expect(await read()).toContain('"two"');
		stream.abort();
	});

	it('sends a comment when it has been quiet, so the connection is kept', async () => {
		const { read, stream } = openStream();
		await read();
		await vi.advanceTimersByTimeAsync(heartbeatInMs);
		expect(await read()).toBe(': still here\n\n');
		stream.abort();
	});

	it('ends at the next heartbeat after signing out', async () => {
		let isSignedIn = true;
		const { read, reader, finished, close } = openStream({ isStillAllowed: () => isSignedIn });
		await read();
		isSignedIn = false;
		await vi.advanceTimersByTimeAsync(heartbeatInMs);
		await finished;
		expect(close).toHaveBeenCalledOnce();
		expect((await reader.read()).done).toBe(true);
	});

	it('sends nothing more once signed out, without waiting for the heartbeat', async () => {
		let isSignedIn = true;
		const { read, reader, tell, finished } = openStream({ isStillAllowed: () => isSignedIn });
		await read();
		tell(detailsEvent('before'));
		expect(await read()).toContain('"before"');
		isSignedIn = false;
		tell(detailsEvent('after'));
		await finished;
		expect((await reader.read()).done).toBe(true);
	});

	it('ends and stops listening when the browser leaves', async () => {
		const { read, reader, finished, close } = openStream();
		await read();
		await reader.cancel();
		await finished;
		expect(close).toHaveBeenCalledOnce();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('ends when the server stops, including when it already has', async () => {
		const stopping = new AbortController();
		const { finished, close } = openStream({ stopping: stopping.signal });
		stopping.abort();
		await finished;
		expect(close).toHaveBeenCalledOnce();
		await openStream({ stopping: stopping.signal }).finished;
	});

	it('gives up on a browser that has stopped reading', async () => {
		const { tell, finished, close } = openStream();
		for (let index = 0; index < 1_100; index += 1) tell(detailsEvent('x'));
		await finished;
		expect(close).toHaveBeenCalledOnce();
	});
});
