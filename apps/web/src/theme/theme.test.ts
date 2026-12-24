import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { resolveTheme, ThemeStorageKey } from './theme.ts';

const script = readFileSync(new URL('../../public/theme.js', import.meta.url), 'utf8');

function themeFromScript(stored: string | null, systemIsDark: boolean): string | undefined {
	const documentElement: { dataset: { theme?: string } } = { dataset: {} };
	runInNewContext(script, {
		localStorage: { getItem: (key: string) => (key === ThemeStorageKey ? stored : null) },
		matchMedia: () => ({ matches: systemIsDark }),
		document: { documentElement },
	});
	return documentElement.dataset.theme;
}

describe('public/theme.js', () => {
	it.each([
		['system', null],
		['light', 'light'],
		['dark', 'dark'],
	] as const)('paints the same theme the app settles on for %s', (preference, stored) => {
		for (const systemIsDark of [true, false]) {
			expect(themeFromScript(stored, systemIsDark)).toBe(resolveTheme(preference, systemIsDark));
		}
	});
});
