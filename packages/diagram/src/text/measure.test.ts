import { describe, expect, it } from 'vitest';
import { measureText, type TextFont, truncateText, wrapText } from './measure.ts';

const font: TextFont = { fontSize: 14, bold: false, italic: false };

describe('measureText', () => {
	it('scales with the font size and widens for bold', () => {
		const text = 'Waitlist service';
		expect(measureText(text, { ...font, fontSize: 28 })).toBeCloseTo(measureText(text, font) * 2);
		expect(measureText(text, { ...font, bold: true })).toBeGreaterThan(measureText(text, font));
	});

	it('kerns pairs of letters', () => {
		const apart = measureText('A', font) + measureText('V', font);
		expect(measureText('AV', font)).toBeLessThan(apart);
	});

	it('gives letters outside the font a sensible width', () => {
		expect(measureText('日本', font)).toBe(28);
		expect(measureText('🚀', font)).toBe(14);
		expect(measureText('👨‍👩‍👧', font)).toBe(14);
		expect(measureText('🇬🇧', font)).toBe(14);
		expect(measureText('ሀ', font)).toBeCloseTo(8.4);
	});
});

describe('wrapText', () => {
	it('never makes a line wider than asked, whatever the text', () => {
		const text =
			'Reads https://example.com/a/very/long/path?with=query and ProductionDatabaseReplicationGroup 日本語のとても長いテキスト, then stops.';
		for (let width = 40; width <= 400; width += 7) {
			for (const line of wrapText(text, width, font)) {
				expect(measureText(line, font)).toBeLessThanOrEqual(width + 0.01);
			}
		}
	});

	it('keeps every letter', () => {
		const text = 'pine-cabin-waitlist-link-signing ProductionDatabase aaaaaaaaaaaaaaaaaaaaaaaaaa';
		const joined = wrapText(text, 60, font).join('');
		expect(joined).toBe(text.replaceAll(' ', ''));
	});

	it('honours line breaks, with empty lines', () => {
		expect(wrapText('one\r\ntwo\rthree\n\nfour', 200, font)).toEqual([
			'one',
			'two',
			'three',
			'',
			'four',
		]);
	});

	it('cuts a word that is too long after punctuation, and starts it on its own line', () => {
		expect(wrapText('Queue pine-cabin-waitlist-link-signing worker', 140, font)).toEqual([
			'Queue',
			'pine-cabin-waitlist-',
			'link-signing worker',
		]);
	});

	it('leaves a word whole when it fits on a line', () => {
		expect(wrapText('A long-running job', 100, font)).toEqual(['A long-running', 'job']);
	});

	it('keeps leading spaces and drops trailing ones', () => {
		expect(wrapText('  id: uuid  ', 300, font)).toEqual(['  id: uuid']);
	});

	it('gives one letter a line when nothing fits', () => {
		expect(wrapText('abc', 1, font)).toEqual(['a', 'b', 'c']);
		expect(wrapText('👨‍👩‍👧👨‍👩‍👧', 1, font)).toEqual(['👨‍👩‍👧', '👨‍👩‍👧']);
	});

	it('drops characters that cannot be drawn', () => {
		expect(wrapText('a\u0000b\u0008c\ud800d', 200, font)).toEqual(['abcd']);
	});
});

describe('truncateText', () => {
	it('ends with an ellipsis that fits', () => {
		const short = truncateText('timestamp with time zone', 80, font);
		expect(short).toMatch(/^timest.*…$/);
		expect(measureText(short, font)).toBeLessThanOrEqual(80);
		expect(truncateText('uuid', 80, font)).toBe('uuid');
	});
});
