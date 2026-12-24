const minuteInMs = 60_000;
const hourInMs = 60 * minuteInMs;
const dayInMs = 24 * hourInMs;

const relative = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });
const dayAndMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const wholeDate = new Intl.DateTimeFormat('en-GB', {
	day: 'numeric',
	month: 'long',
	year: 'numeric',
});
const dateAndTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeStyle: 'short' });

function startOfDay(time: Date): number {
	return new Date(time.getFullYear(), time.getMonth(), time.getDate()).getTime();
}

/** Reads well after a verb, as in `Edited 5 minutes ago` or `Edited 12 March`. */
export function formatTimeAgo(time: Date, now: Date): string {
	const age = now.getTime() - time.getTime();
	if (age < minuteInMs) return 'just now';
	if (age < hourInMs) return relative.format(-Math.floor(age / minuteInMs), 'minute');
	const days = Math.round((startOfDay(now) - startOfDay(time)) / dayInMs);
	if (days === 0) return relative.format(-Math.floor(age / hourInMs), 'hour');
	if (days < 7) return relative.format(-days, 'day');
	return (time.getFullYear() === now.getFullYear() ? dayAndMonth : wholeDate).format(time);
}

export function formatDateAndTime(time: Date): string {
	return dateAndTime.format(time);
}

/** Rounded up, so waiting this long is always enough. */
export function formatWait(seconds: number): string {
	if (seconds < 90) return seconds === 1 ? '1 second' : `${seconds} seconds`;
	return `${Math.ceil(seconds / 60)} minutes`;
}
