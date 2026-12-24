import type { Chart } from '@chart/contract';
import { TriangleAlert, X } from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { chartEvents, createTransport } from '../api/client.ts';
import { IconButton } from '../components/Button.tsx';
import { LinkButton } from '../components/LinkButton.tsx';
import styles from './ChartEditor.module.css';
import { Canvas, CanvasContext, CanvasController } from './canvas/index.ts';
import { BottomBar, Inspector, ShapePanel, TopBar } from './panels/index.ts';
import { closeWhenSaved, takeBack } from './state/closeWhenSaved.ts';
import {
	EditorContext,
	type EditorStores,
	useEditor,
	useEditorActions,
} from './state/EditorContext.ts';
import { createEditorStore } from './state/editorStore.ts';
import { createViewportStore } from './state/viewport.ts';

export interface ChartEditorProps {
	chart: Chart;
	/** The public view of a shared chart: nothing is saved and nothing arrives live. */
	readOnly?: boolean;
}

interface Session {
	stores: EditorStores;
	controller: CanvasController;
}

function openSession(chart: Chart, readOnly: boolean): Session {
	const stores: EditorStores = {
		editor: takeBack(chart.id) ?? createEditorStore(chart, createTransport(chart.id), { readOnly }),
		viewport: createViewportStore(),
	};
	return { stores, controller: new CanvasController(stores) };
}

function useLiveChart({ stores, controller }: Session, chartId: string, readOnly: boolean): void {
	const { actions } = stores.editor;
	useEffect(() => {
		if (readOnly) return;
		const stop = chartEvents(chartId, actions.receive, actions.setConnected);
		return () => {
			stop();
			actions.setConnected(false);
		};
	}, [chartId, readOnly, actions]);

	useEffect(() => {
		if (readOnly) return;
		const warn = (event: BeforeUnloadEvent): void => {
			controller.finishText();
			if (actions.hasUnsavedChanges()) event.preventDefault();
		};
		window.addEventListener('beforeunload', warn);
		return () => window.removeEventListener('beforeunload', warn);
	}, [readOnly, actions, controller]);
}

const closing = new WeakMap<EditorStores, ReturnType<typeof setTimeout>>();

/** Development mounts everything twice, so closing waits to see whether the editor comes back. */
function useSessionEnd({ stores, controller }: Session): void {
	useEffect(() => {
		clearTimeout(closing.get(stores));
		return () => {
			controller.finishText();
			closing.set(
				stores,
				setTimeout(() => closeWhenSaved(stores.editor)),
			);
		};
	}, [stores, controller]);
}

function Problems(): ReactElement | null {
	const problem = useEditor((state) => state.problem);
	const isGone = useEditor((state) => state.deletedElsewhere);
	const actions = useEditorActions();
	if (!problem && !isGone) return null;
	return (
		<div className={styles.problem} role="alert">
			<TriangleAlert size={16} aria-hidden />
			<span className={styles.message}>
				{isGone ? 'This chart was moved to the bin, so it can no longer be changed.' : problem}
			</span>
			{isGone ? (
				<LinkButton to="/">Go to your charts</LinkButton>
			) : (
				<IconButton icon={X} label="Dismiss" onClick={() => actions.showProblem(null)} />
			)}
		</div>
	);
}

/** Pinching over a panel would otherwise zoom the whole page, and the panels out of view with it. */
function keepPageSize(element: HTMLElement | null): (() => void) | undefined {
	const stopZoom = (event: WheelEvent): void => {
		if (event.ctrlKey || event.metaKey) event.preventDefault();
	};
	element?.addEventListener('wheel', stopZoom, { passive: false });
	return () => element?.removeEventListener('wheel', stopZoom);
}

export function ChartEditor({ chart, readOnly = false }: ChartEditorProps): ReactElement {
	const [session] = useState(() => openSession(chart, readOnly));
	useSessionEnd(session);
	useLiveChart(session, chart.id, readOnly);
	return (
		<EditorContext value={session.stores}>
			<CanvasContext value={session.controller}>
				<div ref={keepPageSize} className={styles.editor}>
					<div className={styles.top}>
						<TopBar {...(readOnly ? { sharedToken: chart.id } : {})} />
						<Problems />
					</div>
					<div className={styles.left}>
						<ShapePanel />
					</div>
					<main className={styles.canvas}>
						<Canvas />
					</main>
					<div className={styles.right}>
						<Inspector />
					</div>
					<div className={styles.bottom}>
						<BottomBar />
					</div>
				</div>
			</CanvasContext>
		</EditorContext>
	);
}
