import type { Id } from '@chart/diagram';
import { keepPageWhenSignedOut } from '../../api/signedOut.ts';
import { showToast } from '../../components/toasts.ts';
import type { EditorStore } from './editorStore.ts';

/** Saving usually takes a moment, which nobody needs to hear about. */
const worthMentioningAfterInMs = 2_000;

function askBeforeClosing(event: BeforeUnloadEvent): void {
	event.preventDefault();
}

interface Goodbye {
	editor: EditorStore;
	cancel(): void;
}

const goodbyes = new Map<Id, Goodbye>();

/**
 * The store of a chart that was left with changes still to save, for opening the same chart again.
 * Asking twice gives the same one: React may render more often than it mounts.
 */
export function takeBack(chartId: Id): EditorStore | null {
	const goodbye = goodbyes.get(chartId);
	goodbye?.cancel();
	return goodbye?.editor ?? null;
}

/** For a chart that has been left: keeps its store going until the last change has been sent. */
export function closeWhenSaved(editor: EditorStore): void {
	const { actions } = editor;
	const { chartId, title } = editor.getState();
	if (!actions.hasUnsavedChanges()) {
		goodbyes.delete(chartId);
		actions.dispose();
		return;
	}
	actions.showProblem(null);
	const letPageGo = keepPageWhenSignedOut();
	window.addEventListener('beforeunload', askBeforeClosing);
	let isMentioned = false;
	const timer = setTimeout(() => {
		isMentioned = true;
		showToast(`${title} has changes that are not saved yet. Keep this tab open.`, {
			tone: 'problem',
		});
	}, worthMentioningAfterInMs);

	const stopWatching = editor.subscribe(({ problem }) => {
		if (problem) {
			showToast(`A change to ${title} was not saved. ${problem}`, { tone: 'problem' });
			actions.showProblem(null);
			return;
		}
		if (actions.hasUnsavedChanges()) return;
		cancel();
		goodbyes.delete(chartId);
		actions.dispose();
		if (isMentioned) showToast(`The changes to ${title} are saved now.`);
	});
	let isOver = false;
	const cancel = (): void => {
		if (isOver) return;
		isOver = true;
		stopWatching();
		clearTimeout(timer);
		window.removeEventListener('beforeunload', askBeforeClosing);
		letPageGo();
	};
	goodbyes.set(chartId, { editor, cancel });
}
