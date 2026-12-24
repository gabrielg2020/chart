import type { LayoutDirection } from '@chart/contract';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { layoutPage, userMessageFor } from '../../../api/client.ts';
import { Button } from '../../../components/Button.tsx';
import { Segmented, type SegmentedOption } from '../../../components/Segmented.tsx';
import { useCanvasCommands } from '../../canvas/index.ts';
import { currentPage, useEditor, useEditorStores } from '../../state/EditorContext.ts';
import { applyLayout } from '../logic/applyLayout.ts';
import { setPreferences, type TidySpacing, usePanels } from '../panelStore.ts';
import styles from './topBar.module.css';

const directions: SegmentedOption<LayoutDirection>[] = [
	{ value: 'right', label: 'Left to right', icon: ArrowRight },
	{ value: 'down', label: 'Top to bottom', icon: ArrowDown },
	{ value: 'left', label: 'Right to left', icon: ArrowLeft },
	{ value: 'up', label: 'Bottom to top', icon: ArrowUp },
];
const spacings: SegmentedOption<TidySpacing>[] = [
	{ value: 'compact', label: 'Tight' },
	{ value: 'normal', label: 'Normal' },
	{ value: 'roomy', label: 'Roomy' },
];

/** Arranges the whole page, as one change that can be undone. */
export function TidyUp({ onDone }: { onDone: () => void }): ReactElement {
	const { editor } = useEditorStores();
	const canvas = useCanvasCommands();
	const direction = usePanels((state) => state.tidyDirection);
	const spacing = usePanels((state) => state.tidySpacing);
	const isEmpty = useEditor((state) => Object.keys(currentPage(state).nodes).length === 0);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	const tidy = async (): Promise<void> => {
		const page = currentPage(editor.getState());
		setBusy(true);
		setProblem(null);
		try {
			const { page: tidied } = await layoutPage({ page, direction, spacing });
			editor.actions.changeDocument(
				(document) => ({
					...document,
					pages: document.pages.map((current) =>
						current.id === page.id ? applyLayout(current, tidied) : current,
					),
				}),
				{ keepPreview: true },
			);
			if (editor.getState().pageId === page.id) canvas.fitToPage();
			onDone();
		} catch (error) {
			setProblem(userMessageFor(error));
			setBusy(false);
		}
	};

	return (
		<div className={styles.tidy}>
			<div className={styles.tidyRow}>
				<span aria-hidden>Direction</span>
				<Segmented
					label="Direction"
					options={directions}
					value={direction}
					onChange={(tidyDirection) => setPreferences({ tidyDirection })}
				/>
			</div>
			<div className={styles.tidyRow}>
				<span aria-hidden>Spacing</span>
				<Segmented
					label="Spacing"
					options={spacings}
					value={spacing}
					onChange={(tidySpacing) => setPreferences({ tidySpacing })}
				/>
			</div>
			{problem && (
				<p role="alert" className={styles.problem}>
					{problem}
				</p>
			)}
			<Button
				variant="primary"
				data-autofocus
				disabled={busy || isEmpty}
				onClick={() => void tidy()}
			>
				{busy ? 'Tidying up' : 'Tidy up this page'}
			</Button>
		</div>
	);
}
