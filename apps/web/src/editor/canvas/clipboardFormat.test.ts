import { describe, expect, it } from 'vitest';
import { readClipboard, textShape, writeClipboard } from './clipboardFormat.ts';
import { box, line } from './testPages.ts';

const nodes = [
	box('a', 0, 0, { text: 'Café <b>&"日本' }),
	box('b', 200, 0, { text: 'Two\nlines' }),
];
const edges = [line('ab', 'a', 'b', { text: 'calls' })];

describe('the clipboard', () => {
	it('brings back exactly what was copied', () => {
		const copied = { nodes, edges, pickedLines: ['ab'] };
		expect(readClipboard(writeClipboard(copied))).toEqual(copied);
	});

	it('survives browsers and systems that wrap the HTML', () => {
		const { html, text } = writeClipboard({ nodes, edges });
		const wrapped = `<html><body><!--StartFragment-->${html}<!--EndFragment--></body></html>`;
		expect(readClipboard({ html: wrapped, text })?.nodes).toHaveLength(2);
	});

	it('gives other programs readable text, with nothing in it that acts as HTML', () => {
		const { html, text } = writeClipboard({ nodes, edges });
		expect(text).toBe('Café <b>&"日本\nTwo\nlines\ncalls');
		expect(html).not.toContain('<b>');
	});

	it('is not fooled by anything else', () => {
		expect(readClipboard({ html: '<p>Hello</p>', text: 'Hello' })).toBeNull();
		expect(readClipboard({ html: '', text: '{"type":"something/else"}' })).toBeNull();
		expect(readClipboard({ html: '<i data-chart-elements="!!"></i>', text: '' })).toBeNull();
		const broken = btoa(
			JSON.stringify({ type: 'chart/elements', nodes: [{ id: 'x' }], edges: [] }),
		);
		expect(readClipboard({ html: `<i data-chart-elements="${broken}"></i>`, text: '' })).toBeNull();
	});
});

describe('textShape', () => {
	it('fits short text on one line and wraps long text', () => {
		const short = textShape('Hello');
		const long = textShape('word '.repeat(60));
		expect(short?.shape).toBe('general.text');
		expect(short?.width).toBeLessThan(100);
		expect(long?.width).toBeLessThanOrEqual(420);
		expect(long?.height).toBeGreaterThan((short?.height ?? 0) * 2);
	});

	it('ignores blank text', () => {
		expect(textShape(' \r\n ')).toBeNull();
	});
});
