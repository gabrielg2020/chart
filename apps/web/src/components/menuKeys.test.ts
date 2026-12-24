import { describe, expect, it } from 'vitest';
import { nextMenuIndex } from './menuKeys.ts';

const labels = ['Open in new tab', 'Rename', 'Move to folder', 'Duplicate', 'Move to bin'];

describe('nextMenuIndex', () => {
	it.each([
		['ArrowDown', 0, 1],
		['ArrowDown', 4, 0],
		['ArrowUp', 1, 0],
		['ArrowUp', 0, 4],
		['Home', 3, 0],
		['End', 1, 4],
	])('%s from %i goes to %i', (key, from, to) => {
		expect(nextMenuIndex(labels, from, key)).toBe(to);
	});

	it('goes round the items that start with a letter', () => {
		expect(nextMenuIndex(labels, 0, 'm')).toBe(2);
		expect(nextMenuIndex(labels, 2, 'M')).toBe(4);
		expect(nextMenuIndex(labels, 4, 'm')).toBe(2);
		expect(nextMenuIndex(labels, 1, 'r')).toBe(1);
	});

	it('starts from the top when nothing has focus yet', () => {
		expect(nextMenuIndex(labels, -1, 'ArrowDown')).toBe(0);
		expect(nextMenuIndex(labels, -1, 'ArrowUp')).toBe(4);
		expect(nextMenuIndex(labels, -1, 'o')).toBe(0);
	});

	it('leaves every other key alone', () => {
		for (const key of ['x', ' ', 'Enter', 'Shift', 'F2'])
			expect(nextMenuIndex(labels, 0, key), key).toBeNull();
		expect(nextMenuIndex([], -1, 'ArrowDown')).toBeNull();
	});
});
