import { type Id, newId } from '@chart/diagram';
import { useMemo } from 'react';
import { showToast } from '../../../components/toasts.ts';
import { useEditorStores } from '../../state/EditorContext.ts';
import {
	addPage,
	duplicatePage,
	movePage,
	removePage,
	renamePage,
	restorePage,
} from '../logic/pageChanges.ts';

export interface PageActions {
	add: () => void;
	duplicate: (id: Id) => void;
	rename: (id: Id, name: string) => void;
	move: (id: Id, to: number) => void;
	remove: (id: Id) => void;
}

export function usePageActions(): PageActions {
	const { editor } = useEditorStores();
	return useMemo(() => {
		const { actions } = editor;
		return {
			add() {
				const id = newId();
				actions.changeDocument((document) => addPage(document, id));
				actions.setPage(id);
			},
			duplicate(id) {
				const copyId = newId();
				actions.changeDocument((document) => duplicatePage(document, id, copyId));
				actions.setPage(copyId);
			},
			rename: (id, name) => actions.changeDocument((document) => renamePage(document, id, name)),
			move: (id, to) => actions.changeDocument((document) => movePage(document, id, to)),
			remove(id) {
				const { pages } = editor.getState().document;
				const index = pages.findIndex((page) => page.id === id);
				const page = pages[index];
				if (!page || pages.length < 2) return;
				const neighbour = pages[index + 1] ?? pages[index - 1];
				if (editor.getState().pageId === id && neighbour) actions.setPage(neighbour.id);
				actions.changeDocument((document) => removePage(document, id));
				showToast(`Deleted “${page.name}”`, {
					action: {
						label: 'Undo',
						onSelect: () => {
							actions.changeDocument((document) => restorePage(document, page, index), {
								keepPreview: true,
							});
							actions.setPage(id);
						},
					},
				});
			},
		};
	}, [editor]);
}
