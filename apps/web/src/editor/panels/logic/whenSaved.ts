import type { EditorStore } from '../../state/editorStore.ts';

const longestWaitInMs = 5_000;

/** Waits for the last change to reach the server, for anything that works from the stored chart. */
export function whenSaved(editor: EditorStore): Promise<boolean> {
	if (!editor.actions.hasUnsavedChanges()) return Promise.resolve(true);
	return new Promise((resolve) => {
		const finish = (saved: boolean): void => {
			clearTimeout(timer);
			stop();
			resolve(saved);
		};
		const timer = setTimeout(() => finish(false), longestWaitInMs);
		const stop = editor.subscribe(() => {
			if (!editor.actions.hasUnsavedChanges()) finish(true);
		});
	});
}
