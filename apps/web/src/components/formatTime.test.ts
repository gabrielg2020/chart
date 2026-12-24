import { describe, expect, it } from 'vitest';
import { formatTimeAgo, formatWait } from './formatTime.ts';

const now = new Date(2026, 2, 12, 9, 0);

describe('formatTimeAgo', () => {
	it.each([
		['just now', new Date(2026, 2, 12, 8, 59, 30)],
		['5 minutes ago', new Date(2026, 2, 12, 8, 54, 30)],
		['3 hours ago', new Date(2026, 2, 12, 5, 30)],
		// Ten hours earlier, but the calendar day before.
		['yesterday', new Date(2026, 2, 11, 23, 0)],
		['6 days ago', new Date(2026, 2, 6, 22, 0)],
		['5 March', new Date(2026, 2, 5, 9, 0)],
		['12 March 2025', new Date(2025, 2, 12, 9, 0)],
	])('says %s', (expected, time) => {
		expect(formatTimeAgo(time, now)).toBe(expected);
	});
});

describe('formatWait', () => {
	it('never promises less than the wait', () => {
		expect(formatWait(1)).toBe('1 second');
		expect(formatWait(45)).toBe('45 seconds');
		expect(formatWait(121)).toBe('3 minutes');
	});
});
