import type { Page } from '@chart/diagram';
import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { EditorActions, EditorState, EditorStore } from './editorStore.ts';
import type { ViewportState, ViewportStore } from './viewport.ts';

export interface EditorStores {
	editor: EditorStore;
	viewport: ViewportStore;
}

export const EditorContext = createContext<EditorStores | null>(null);

export class MissingEditorError extends Error {
	readonly code = 'MISSING_EDITOR';
	constructor() {
		super('Editor hooks only work inside EditorContext');
		this.name = 'MissingEditorError';
	}
}

export function useEditorStores(): EditorStores {
	const stores = useContext(EditorContext);
	if (!stores) throw new MissingEditorError();
	return stores;
}

/** The selector must return something stable, not a new array or object on each call. */
export function useEditor<Value>(selector: (state: EditorState) => Value): Value {
	return useStore(useEditorStores().editor, selector);
}

export function useEditorActions(): EditorActions {
	return useEditorStores().editor.actions;
}

export function useViewport<Value>(selector: (state: ViewportState) => Value): Value {
	return useStore(useEditorStores().viewport, selector);
}

export function currentPage(state: EditorState): Page {
	return (
		state.document.pages.find((page) => page.id === state.pageId) ??
		(state.document.pages[0] as Page)
	);
}
