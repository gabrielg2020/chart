import { findShape } from '@chart/catalogue';
import { createStore } from 'zustand/vanilla';

const storageKey = 'chart.recentShapes';
export const RecentShapeLimit = 12;

export function withRecent(recent: readonly string[], shapeId: string): string[] {
	return [shapeId, ...recent.filter((id) => id !== shapeId)].slice(0, RecentShapeLimit);
}

/** Reads what was stored, ignoring anything that is not a shape in the catalogue any more. */
export function parseRecent(stored: string | null): string[] {
	if (!stored) return [];
	try {
		const parsed: unknown = JSON.parse(stored);
		if (!Array.isArray(parsed)) return [];
		return parsed
			.filter((id): id is string => typeof id === 'string' && findShape(id) !== undefined)
			.slice(0, RecentShapeLimit);
	} catch {
		return [];
	}
}

function loadRecent(): string[] {
	return typeof localStorage === 'undefined' ? [] : parseRecent(localStorage.getItem(storageKey));
}

export const RecentShapesStore = createStore<{ shapeIds: string[] }>(() => ({
	shapeIds: loadRecent(),
}));

export function noteShapeUsed(shapeId: string): void {
	const shapeIds = withRecent(RecentShapesStore.getState().shapeIds, shapeId);
	RecentShapesStore.setState({ shapeIds });
	localStorage.setItem(storageKey, JSON.stringify(shapeIds));
}
