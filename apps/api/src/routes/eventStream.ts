import type { ChartEvent } from '@chart/contract';
import type { SSEStreamingApi } from 'hono/streaming';

/** Further behind than this, it is quicker for a browser to reconnect and fetch the chart again. */
const longestQueue = 1_000;

export interface EventStreamOptions {
	/** Starts listening and returns how to stop, along with the revision at that moment. */
	open(listener: (event: ChartEvent) => void): { revision: number; close: () => void };
	isStillAllowed(): boolean;
	heartbeatInMs: number;
	/** Fires when the server is shutting down. */
	stopping?: AbortSignal | undefined;
}

/** Sends events in order until the browser leaves, its session ends or the server stops. */
export async function sendChartEvents(
	stream: SSEStreamingApi,
	{ open, isStillAllowed, heartbeatInMs, stopping }: EventStreamOptions,
): Promise<void> {
	const queue: ChartEvent[] = [];
	let isHeartbeatDue = false;
	let wake = (): void => {};
	const end = (): void => stream.abort();

	const { revision, close } = open((event) => {
		queue.push(event);
		if (queue.length > longestQueue) end();
		wake();
	});
	const heartbeat = setInterval(() => {
		if (!isStillAllowed()) end();
		isHeartbeatDue = true;
		wake();
	}, heartbeatInMs);
	stream.onAbort(() => wake());
	stopping?.addEventListener('abort', end, { once: true });
	if (stopping?.aborted) end();

	const send = (event: ChartEvent): Promise<void> =>
		stream.writeSSE({ data: JSON.stringify(event) });
	try {
		await send({ type: 'ready', revision });
		while (!stream.aborted) {
			const event = queue.shift();
			if (event) {
				if (isStillAllowed()) await send(event);
				else end();
			} else if (isHeartbeatDue) {
				isHeartbeatDue = false;
				await stream.write(': still here\n\n');
			} else {
				await new Promise<void>((resolve) => {
					wake = resolve;
				});
			}
		}
	} finally {
		clearInterval(heartbeat);
		stopping?.removeEventListener('abort', end);
		close();
	}
}
