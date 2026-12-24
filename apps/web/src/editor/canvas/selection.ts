import { type ChartEdge, type ChartNode, type Id, nodeTextLayout, type Page } from '@chart/diagram';
import { currentPage } from '../state/EditorContext.ts';
import type { EditorState } from '../state/editorStore.ts';

export function selectedNodes(state: EditorState): ChartNode[] {
	const { nodes } = currentPage(state);
	return [...state.selection].flatMap((id) => nodes[id] ?? []);
}

export function selectedEdges(state: EditorState): ChartEdge[] {
	const { edges } = currentPage(state);
	return [...state.selection].flatMap((id) => edges[id] ?? []);
}

export function isLocked(page: Page, id: Id): boolean {
	return (page.nodes[id] ?? page.edges[id])?.locked ?? false;
}

export function unlockedIds(page: Page, ids: Iterable<Id>): Id[] {
	return [...ids].filter((id) => !isLocked(page, id));
}

/** Titles are bold unless told otherwise, so the style alone does not say. */
export function isBold(element: ChartNode | ChartEdge): boolean {
	return 'shape' in element ? nodeTextLayout(element).font.bold : element.style.bold === true;
}
