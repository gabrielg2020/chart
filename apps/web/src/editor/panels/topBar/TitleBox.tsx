import type { ReactElement } from 'react';
import { userMessageFor } from '../../../api/client.ts';
import { useUpdateChart } from '../../../api/queries.ts';
import { showToast } from '../../../components/toasts.ts';
import { useCanvasController } from '../../canvas/CanvasContext.ts';
import { useEditor, useEditorActions } from '../../state/EditorContext.ts';
import { useDraft } from '../controls/useDraft.ts';
import styles from './topBar.module.css';

/** Returns how to change the title or folder, shown at once and put back if it is refused. */
export function useChangeDetails(): (changes: { title?: string; folder?: string | null }) => void {
	const id = useEditor((state) => state.chartId);
	const title = useEditor((state) => state.title);
	const folder = useEditor((state) => state.folder);
	const { setDetails } = useEditorActions();
	const { mutate } = useUpdateChart();
	return (changes) => {
		setDetails({ title, folder, ...changes });
		mutate(
			{ id, changes },
			{
				onError: (error) => {
					setDetails({ title, folder });
					showToast(userMessageFor(error), { tone: 'problem' });
				},
			},
		);
	};
}

/** The name of the chart, which is also where it is changed. */
export function TitleBox(): ReactElement {
	const title = useEditor((state) => state.title);
	const readOnly = useEditor((state) => state.readOnly);
	const change = useChangeDetails();
	const canvas = useCanvasController();
	const draft = useDraft(title, (typed) => {
		const next = typed.trim();
		if (next !== '' && next !== title) change({ title: next });
	});
	if (readOnly) {
		return (
			<h1 className={styles.title} title={title}>
				{title}
			</h1>
		);
	}
	return (
		<h1 className={styles.titleHeading}>
			<input
				type="text"
				className={styles.title}
				aria-label="Chart name"
				title={title}
				maxLength={200}
				spellCheck={false}
				value={draft.text}
				onChange={(event) => draft.type(event.target.value)}
				onFocus={(event) => event.currentTarget.select()}
				onMouseDown={(event) => {
					// Typing after the first click replaces the name. A second click places the cursor.
					if (document.activeElement === event.currentTarget) return;
					event.preventDefault();
					event.currentTarget.focus();
				}}
				onBlur={draft.commit}
				onKeyDown={(event) => {
					if (event.key === 'Escape') draft.cancel();
					if (event.key === 'Enter') canvas.focus();
				}}
			/>
		</h1>
	);
}
