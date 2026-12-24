import { useEffect, useState } from 'react';
import { useLocation, useNavigationType, useSearchParams } from 'react-router';
import { type ChartOrder, ChartOrders } from './chartLists.ts';

/** `folder` is null for every chart, in a folder or not. */
export type Place = { bin: true } | { bin: false; folder: string | null };

export const ChartLayouts = ['grid', 'list'] as const;
export type ChartLayout = (typeof ChartLayouts)[number];

export function placeAddress(place: Place): string {
	if (place.bin) return '/?bin';
	return place.folder === null ? '/' : `/?${new URLSearchParams({ folder: place.folder })}`;
}

export function placeName(place: Place): string {
	return place.bin ? 'Bin' : (place.folder ?? 'All charts');
}

function readChoice<Value extends string>(key: string, allowed: readonly Value[]): Value {
	let stored: string | null = null;
	try {
		stored = localStorage.getItem(key);
	} catch {
		// Storage is off, so the first choice is as good as any.
	}
	return allowed.find((value) => value === stored) ?? (allowed[0] as Value);
}

function useStoredChoice<Value extends string>(
	key: string,
	allowed: readonly Value[],
): [Value, (value: Value) => void] {
	const [value, setValue] = useState(() => readChoice(key, allowed));
	const choose = (next: Value): void => {
		setValue(next);
		try {
			localStorage.setItem(key, next);
		} catch {
			// Kept until the page closes.
		}
	};
	return [value, choose];
}

/**
 * The address catches up a moment after each key, too late for a text box to be drawn from it. So the
 * text is kept here, and only follows the address when something other than typing changes it.
 */
function useSearchText(inAddress: string): [string, (text: string) => void] {
	const [text, setText] = useState(inAddress);
	const { key } = useLocation();
	const isTyping = useNavigationType() === 'REPLACE';
	// biome-ignore lint/correctness/useExhaustiveDependencies: the key changes with every navigation, even to the same address
	useEffect(() => {
		if (!isTyping) setText(inAddress);
	}, [key, isTyping, inAddress]);
	return [text, setText];
}

export interface DashboardView {
	place: Place;
	query: string;
	setQuery: (query: string) => void;
	order: ChartOrder;
	setOrder: (order: ChartOrder) => void;
	layout: ChartLayout;
	setLayout: (layout: ChartLayout) => void;
}

/** Where you are and what you searched for live in the address, so going back returns to both. */
export function useDashboardView(): DashboardView {
	const [parameters, setParameters] = useSearchParams();
	const [query, setQuery] = useSearchText(parameters.get('q') ?? '');
	const [order, setOrder] = useStoredChoice('chart.order', ChartOrders);
	const [layout, setLayout] = useStoredChoice('chart.layout', ChartLayouts);
	return {
		place: parameters.has('bin')
			? { bin: true }
			: { bin: false, folder: parameters.get('folder') || null },
		query,
		setQuery: (next) => {
			setQuery(next);
			setParameters(
				(current) => {
					const changed = new URLSearchParams(current);
					if (next) changed.set('q', next);
					else changed.delete('q');
					return changed;
				},
				{ replace: true },
			);
		},
		order,
		setOrder,
		layout,
		setLayout,
	};
}
