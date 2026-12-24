import { type ReactElement, useSyncExternalStore } from 'react';
import { formatDateAndTime, formatTimeAgo } from './formatTime.ts';

const refreshInMs = 30_000;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let now = Date.now();

function subscribe(listener: () => void): () => void {
	if (listeners.size === 0) {
		now = Date.now();
		timer = setInterval(() => {
			now = Date.now();
			for (const notify of listeners) notify();
		}, refreshInMs);
	}
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
		if (listeners.size === 0) clearInterval(timer);
	};
}

/** Such as `5 minutes ago`, kept current while it is on screen. The exact time is the tooltip. */
export function TimeAgo({ time }: { time: string }): ReactElement {
	const current = useSyncExternalStore(subscribe, () => now);
	const date = new Date(time);
	return (
		<time dateTime={time} title={formatDateAndTime(date)}>
			{formatTimeAgo(date, new Date(Math.max(current, date.getTime())))}
		</time>
	);
}
