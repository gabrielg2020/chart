import type { ChartEvent } from '@chart/contract';
import type { Id } from '@chart/diagram';
import type { Logger } from 'pino';

export type ChartListener = (event: ChartEvent) => void;

/** Tells everyone watching a chart about each change to it, in the order the changes were saved. */
export class LiveEvents {
	private readonly listeners = new Map<Id, Set<ChartListener>>();

	constructor(private readonly logger?: Logger) {}

	subscribe(chartId: Id, listener: ChartListener): () => void {
		const listeners = this.listeners.get(chartId) ?? new Set();
		this.listeners.set(chartId, listeners);
		// Wrapped, so the same function subscribed twice counts as two.
		const entry: ChartListener = (event) => listener(event);
		listeners.add(entry);
		return () => {
			listeners.delete(entry);
			if (listeners.size === 0 && this.listeners.get(chartId) === listeners) {
				this.listeners.delete(chartId);
			}
		};
	}

	publish(chartId: Id, event: ChartEvent): void {
		for (const listener of [...(this.listeners.get(chartId) ?? [])]) {
			try {
				listener(event);
			} catch (error) {
				// The change is already saved, so one broken listener must not fail it for the rest.
				this.logger?.error({ err: error, chartId }, 'A live event listener failed');
			}
		}
	}

	countListeners(chartId: Id): number {
		return this.listeners.get(chartId)?.size ?? 0;
	}
}
