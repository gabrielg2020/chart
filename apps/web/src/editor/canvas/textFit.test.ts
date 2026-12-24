import { describe, expect, it } from 'vitest';
import { box, line, pageOf } from './testPages.ts';
import { textBoxOf, withText } from './textFit.ts';

describe('withText', () => {
	it('leaves a shape alone while its text fits, and only makes it taller when it does not', () => {
		const page = pageOf([box('a', 0, 0)]);
		expect(withText(page, 'a', 'Short').nodes.a).toMatchObject({ width: 100, height: 60 });
		const grown = withText(page, 'a', 'Many words that need a good few lines to fit in here').nodes
			.a;
		expect(grown?.width).toBe(100);
		expect(grown?.height).toBeGreaterThan(60);
	});

	it('makes room for every row of a table', () => {
		const table = box('t', 0, 0, { shape: 'general.table', text: 'users\nid: uuid' });
		const rows = Array.from({ length: 12 }, (_, index) => `column_${index}: text`);
		const grown = withText(pageOf([table]), 't', ['users', ...rows].join('\n')).nodes.t;
		expect(grown?.height).toBeGreaterThan(12 * 17);
	});

	it('does not resize icons, whose text sits below', () => {
		const icon = box('i', 0, 0, { shape: 'aws.lambda', width: 64, height: 64 });
		const next = withText(pageOf([icon]), 'i', 'A very long name\nover\nseveral\nlines').nodes.i;
		expect(next).toMatchObject({ width: 64, height: 64 });
	});

	it('sets the text of a line', () => {
		const page = pageOf([box('a', 0, 0), box('b', 300, 0)], [line('ab', 'a', 'b')]);
		expect(withText(page, 'ab', 'calls').edges.ab?.text).toBe('calls');
	});
});

it('gives a table a text box with lines as tall as its rows', () => {
	const table = box('t', 0, 0, {
		shape: 'general.table',
		text: 'users\nid: uuid\n---\nname: text',
		width: 200,
		height: 130,
	});
	const place = textBoxOf(table, 'light');
	expect(place.wraps).toBe(false);
	expect(place.y + place.lineHeight * 4).toBeLessThanOrEqual(131);
	expect(place.lineHeight).toBeGreaterThan(20);
});
