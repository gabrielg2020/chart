import { describe, expect, it } from 'vitest';
import { attachmentHeader, toFileName } from './fileNames.ts';

describe('toFileName', () => {
	it.each([
		['Checkout flow', 'Checkout flow.png'],
		['../../etc/passwd', 'etc passwd.png'],
		['a: "b" <c>|d?*', 'a b c d.png'],
		['line\r\nbreak', 'line break.png'],
		['  ...  ', 'chart.png'],
		['日本語', '日本語.png'],
		[`${'🙂'.repeat(200)}`, `${'🙂'.repeat(120)}.png`],
	])('turns %j into %j', (title, name) => {
		expect(toFileName(title, 'png')).toBe(name);
	});
});

describe('attachmentHeader', () => {
	it('names the file plainly and in full', () => {
		expect(attachmentHeader("Café (Alice's).png")).toBe(
			`attachment; filename="Cafe (Alice's).png"; filename*=UTF-8''Caf%C3%A9%20%28Alice%27s%29.png`,
		);
	});

	it.each(['日本語 "x"; y.png', '100%\\.svg', '🙂.png'])('can always be sent for %j', (name) => {
		const header = attachmentHeader(name);
		expect(() => new Headers({ 'Content-Disposition': header })).not.toThrow();
		expect(header.match(/"/g)).toHaveLength(2);
		expect(decodeURIComponent(header.split("UTF-8''")[1] as string)).toBe(name);
	});
});
