import type { LayoutDirection } from '@chart/contract';
import { useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { ShapeFilter } from './logic/shapeSections.ts';

export type TidySpacing = 'compact' | 'normal' | 'roomy';

/** Things that open over the editor, one at a time. `TopBar` draws them. */
export type Overlay =
	'find' | 'share' | 'export' | 'versions' | 'shortcuts' | 'tidy' | 'folder' | 'newFolder';

/** How the owner likes the panels, kept between visits. */
interface PanelPreferences {
	shapesCollapsed: boolean;
	inspectorCollapsed: boolean;
	shapeFilter: ShapeFilter;
	/** Only the sections that have been opened or closed by hand. */
	openSections: Record<string, boolean>;
	tidyDirection: LayoutDirection;
	tidySpacing: TidySpacing;
}

export interface PanelState extends PanelPreferences {
	overlay: Overlay | null;
	/** On a narrow screen the side panels are sheets, and at most one is open. */
	sheet: 'shapes' | 'inspector' | null;
	/** Set until the shape search has taken the cursor, which may be after its panel has opened. */
	searchWanted: boolean;
}

const storageKey = 'chart.panels';
const startingPreferences: PanelPreferences = {
	shapesCollapsed: false,
	inspectorCollapsed: false,
	shapeFilter: 'all',
	openSections: {},
	tidyDirection: 'right',
	tidySpacing: 'normal',
};

function loadPreferences(): PanelPreferences {
	try {
		const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
		return { ...startingPreferences, ...(stored as Partial<PanelPreferences>) };
	} catch {
		return startingPreferences;
	}
}

export const PanelStore = createStore<PanelState>(() => ({
	...loadPreferences(),
	overlay: null,
	sheet: null,
	searchWanted: false,
}));

export function usePanels<Value>(selector: (state: PanelState) => Value): Value {
	return useStore(PanelStore, selector);
}

export function setPreferences(changes: Partial<PanelPreferences>): void {
	PanelStore.setState(changes);
	const state = PanelStore.getState();
	const names = Object.keys(startingPreferences) as (keyof PanelPreferences)[];
	const kept = Object.fromEntries(names.map((name) => [name, state[name]]));
	try {
		localStorage.setItem(storageKey, JSON.stringify(kept));
	} catch {
		// Storage is off or full, so the choice lasts until the page closes.
	}
}

export function setSectionOpen(key: string, open: boolean): void {
	setPreferences({ openSections: { ...PanelStore.getState().openSections, [key]: open } });
}

export function openOverlay(overlay: Overlay): void {
	PanelStore.setState({ overlay });
}

export function closeOverlay(): void {
	PanelStore.setState({ overlay: null });
}

export function setSheet(sheet: PanelState['sheet']): void {
	PanelStore.setState({ sheet });
}

/** Opens the shape panel if it is hidden and puts the cursor in its search box. */
export function focusShapeSearch(): void {
	if (PanelStore.getState().shapesCollapsed) setPreferences({ shapesCollapsed: false });
	PanelStore.setState({ sheet: 'shapes', searchWanted: true });
}

/** The same width as in the panel style sheets, where a query cannot read a variable. */
const narrowQuery = '(max-width: 760px)';

function subscribeToWidth(listener: () => void): () => void {
	const query = window.matchMedia(narrowQuery);
	query.addEventListener('change', listener);
	return () => query.removeEventListener('change', listener);
}

/** True on a phone, where the side panels are sheets and the bars hold less. */
export function useNarrow(): boolean {
	return useSyncExternalStore(subscribeToWidth, () => window.matchMedia(narrowQuery).matches);
}
