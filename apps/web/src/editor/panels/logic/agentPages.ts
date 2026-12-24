import type { ChartDocument, Id } from '@chart/diagram';
import type { EditorState } from '../../state/editorStore.ts';

function pagesThatDiffer(from: ChartDocument, to: ChartDocument): Id[] {
	const before = new Map(from.pages.map((page) => [page.id, page]));
	return to.pages.filter((page) => before.get(page.id) !== page).map((page) => page.id);
}

/** Pages other than the open one that an agent changed between two states of the editor. */
export function pagesChangedByAgent(
	previous: Pick<EditorState, 'agentActivity' | 'document'>,
	next: Pick<EditorState, 'agentActivity' | 'document' | 'pageId'>,
): Id[] {
	if (!next.agentActivity || next.agentActivity === previous.agentActivity) return [];
	return pagesThatDiffer(previous.document, next.document).filter((id) => id !== next.pageId);
}
