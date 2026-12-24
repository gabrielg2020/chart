import { describe, expect, it } from 'vitest';
import { cleanSvg, UnsafeSvgError } from './cleanSvg.ts';

function svg(content: string): string {
	return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24">${content}<path d="M0 0h9v9z"/></svg>`;
}

describe('cleanSvg', () => {
	it.each([
		['a script', '<script>alert(1)</script>'],
		['an event attribute', '<path onclick="alert(1)" d="M1 1h2v2z"/>'],
		['embedded HTML', '<foreignObject><p>hi</p></foreignObject>'],
		['a picture from elsewhere', '<image href="https://example.com/a.png"/>'],
		['a link', '<a href="javascript:alert(1)"><path d="M1 1h2v2z"/></a>'],
		['a reference to another file', '<use xlink:href="https://example.com/a.svg#b"/>'],
		['a fill from elsewhere', '<path fill="url(https://example.com/a.svg#b)" d="M1 1h2v2z"/>'],
	])('removes %s', (_, content) => {
		const cleaned = cleanSvg(svg(content), 'test');
		expect(cleaned).not.toMatch(/script|onclick|foreignObject|example\.com/);
		expect(cleaned).toContain('<path');
	});

	it('refuses a style sheet that loads something', () => {
		const source = svg('<style>@import url(https://example.com/a.css);</style>');
		expect(() => cleanSvg(source, 'test')).toThrow(UnsafeSvgError);
	});

	it('gives the ids of two files different names', () => {
		const source = svg(
			'<defs><linearGradient id="a"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><path fill="url(#a)" d="M1 1h2v2z"/>',
		);
		expect(cleanSvg(source, 'one')).toContain('url(#one-a)');
		expect(cleanSvg(source, 'two')).toContain('url(#two-a)');
	});
});
