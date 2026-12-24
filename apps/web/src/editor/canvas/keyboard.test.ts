import { describe, expect, it } from 'vitest';
import { isTypingKey, startsText } from './keyboard.ts';
import { readingOrder } from './reading.ts';
import { formatShortcut, type KeyPress, matchesShortcut } from './shortcuts.ts';
import { box, container, pageOf } from './testPages.ts';

type Press = KeyPress & { isAltGraph: boolean };

function press(key: string, more: Partial<Press> = {}): Press {
	return {
		key,
		code: '',
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		altKey: false,
		isAltGraph: false,
		...more,
	};
}

describe('matchesShortcut', () => {
	it('tells shortcuts with and without Shift apart', () => {
		const redo = press('Z', { ctrlKey: true, shiftKey: true });
		expect(matchesShortcut('Mod+Shift+Z', redo)).toBe(true);
		expect(matchesShortcut('Mod+Z', redo)).toBe(false);
	});

	it('finds keys by position where Shift or the layout changes the character', () => {
		const front = press('}', { code: 'BracketRight', ctrlKey: true, shiftKey: true });
		expect(matchesShortcut('Mod+Shift+]', front)).toBe(true);
		expect(matchesShortcut('Shift+1', press('!', { code: 'Digit1', shiftKey: true }))).toBe(true);
	});

	it('takes ? however the keyboard makes it', () => {
		expect(matchesShortcut('?', press('?', { shiftKey: true }))).toBe(true);
		expect(matchesShortcut('?', press('?'))).toBe(true);
	});

	it('finds keys with Alt, which changes the letter on a Mac', () => {
		const copyStyle = press('c', { code: 'KeyC', ctrlKey: true, altKey: true });
		expect(matchesShortcut('Mod+Alt+C', copyStyle)).toBe(true);
		expect(matchesShortcut('Mod+Alt+C', { ...copyStyle, key: 'ç' })).toBe(true);
		expect(matchesShortcut('Mod+C', copyStyle)).toBe(false);
		expect(matchesShortcut('Mod+Alt+C', { ...copyStyle, altKey: false })).toBe(false);
	});

	it('writes shortcuts the way each system does', () => {
		expect(formatShortcut('Mod+Shift+G', false)).toBe('Ctrl+Shift+G');
		expect(formatShortcut('Mod+Shift+G', true)).toBe('⌘⇧G');
	});
});

describe('isTypingKey', () => {
	it('takes letters, accents being started and characters from AltGr', () => {
		expect(isTypingKey(press('é'))).toBe(true);
		expect(isTypingKey(press('Dead'))).toBe(true);
		expect(isTypingKey(press('@', { ctrlKey: true, altKey: true, isAltGraph: true }))).toBe(true);
	});

	it('leaves shortcuts, Space and named keys alone', () => {
		expect(isTypingKey(press('c', { ctrlKey: true }))).toBe(false);
		expect(isTypingKey(press(' '))).toBe(false);
		expect(isTypingKey(press('ArrowLeft'))).toBe(false);
	});
});

it('never starts text with the keys that open search and shortcuts', () => {
	expect(startsText(press('a'))).toBe(true);
	expect(startsText(press('/'))).toBe(false);
	expect(startsText(press('?', { shiftKey: true }))).toBe(false);
});

it('reads rows from left to right, and into containers as it meets them', () => {
	const page = pageOf([
		box('below', 0, 500),
		box('right', 700, 12),
		box('inside', 300, 60, { parentId: 'c' }),
		container('c', 200, 0),
		box('left', 0, 8),
	]);
	expect(readingOrder(page)).toEqual(['left', 'c', 'inside', 'right', 'below']);
});
