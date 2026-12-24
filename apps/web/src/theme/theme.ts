import type { Theme } from '@chart/diagram';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

export const ThemePreferences = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof ThemePreferences)[number];

/** `public/theme.js` reads the same key before the app has loaded. */
export const ThemeStorageKey = 'chart.theme';

export function resolveTheme(preference: ThemePreference, systemIsDark: boolean): Theme {
	if (preference === 'system') return systemIsDark ? 'dark' : 'light';
	return preference;
}

function toPreference(value: string | null): ThemePreference {
	return value === 'light' || value === 'dark' ? value : 'system';
}

function readPreference(): ThemePreference {
	try {
		return toPreference(localStorage.getItem(ThemeStorageKey));
	} catch {
		return 'system';
	}
}

const themeStore = createStore<{ preference: ThemePreference; systemIsDark: boolean }>(() => ({
	preference: 'system',
	systemIsDark: false,
}));

/** Called once, before the app is drawn. */
export function startTheme(): void {
	const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
	themeStore.subscribe(({ preference, systemIsDark }) => {
		document.documentElement.dataset.theme = resolveTheme(preference, systemIsDark);
	});
	themeStore.setState({ preference: readPreference(), systemIsDark: systemDark.matches });
	systemDark.addEventListener('change', ({ matches }) =>
		themeStore.setState({ systemIsDark: matches }),
	);
	window.addEventListener('storage', ({ key, newValue }) => {
		if (key === ThemeStorageKey) themeStore.setState({ preference: toPreference(newValue) });
	});
}

function setPreference(preference: ThemePreference): void {
	themeStore.setState({ preference });
	try {
		if (preference === 'system') localStorage.removeItem(ThemeStorageKey);
		else localStorage.setItem(ThemeStorageKey, preference);
	} catch {
		// Storage is off, so the choice lasts until the page closes.
	}
}

export function useTheme(): {
	preference: ThemePreference;
	theme: Theme;
	setPreference: (preference: ThemePreference) => void;
} {
	const { preference, systemIsDark } = useStore(themeStore);
	return { preference, theme: resolveTheme(preference, systemIsDark), setPreference };
}
