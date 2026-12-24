import type { ChartSummary } from '@chart/contract';
import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { userMessageFor } from '../../api/client.ts';
import { useCharts, useDeleteForever } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { PageMessage } from '../../components/PageMessage.tsx';
import { useKeepFocus } from '../../components/useKeepFocus.ts';
import { preloadChartEditor } from '../editor/loadChartEditor.ts';
import { usePageTitle } from '../usePageTitle.ts';
import { ChartGrid } from './ChartGrid.tsx';
import type { ChartItemActions } from './ChartItem.tsx';
import { ChartRows } from './ChartRows.tsx';
import { chooseCharts, listFolders } from './chartLists.ts';
import styles from './DashboardPage.module.css';
import { DropZone } from './DropZone.tsx';
import { FirstVisit } from './FirstVisit.tsx';
import { ImportDialog } from './ImportDialog.tsx';
import { detectImportFormat } from './importSources.ts';
import { LoadingCharts } from './LoadingCharts.tsx';
import { MoveDialog } from './MoveDialog.tsx';
import { RenameDialog } from './RenameDialog.tsx';
import { Sidebar } from './Sidebar.tsx';
import { Toolbar } from './Toolbar.tsx';
import { useChartActions } from './useChartActions.ts';
import { placeName, useDashboardView } from './useDashboardView.ts';
import { useImports } from './useImports.ts';

type OpenDialog = { kind: 'rename' | 'move' | 'delete'; chart: ChartSummary };

export function DashboardPage(): ReactElement {
	const main = useRef<HTMLElement>(null);
	useKeepFocus(main);
	const view = useDashboardView();
	const { place, query, order, layout } = view;
	const folder = place.bin ? null : place.folder;
	usePageTitle(place.bin || folder !== null ? placeName(place) : null);

	const everything = useCharts();
	const bin = useCharts({ bin: true });
	const listed = place.bin ? bin : everything;
	const folders = useMemo(() => listFolders(everything.data ?? []), [everything.data]);
	const charts = useMemo(
		() => chooseCharts(listed.data ?? [], { folder, query, order }),
		[listed.data, folder, query, order],
	);

	const [dialog, setDialog] = useState<OpenDialog | null>(null);
	const actions = useChartActions(folder);
	const deleteForever = useDeleteForever();
	const imports = useImports(folder);
	usePasteToImport(imports.state.step === 'closed' && dialog === null ? imports.open : null);

	// Opening a chart is most likely what comes next.
	useEffect(preloadChartEditor, []);

	const itemActions: ChartItemActions = {
		rename: (chart) => setDialog({ kind: 'rename', chart }),
		move: (chart) => setDialog({ kind: 'move', chart }),
		duplicate: (chart) => void actions.duplicate(chart),
		moveToBin: (chart) => void actions.moveToBin(chart),
		restore: (chart) => void actions.restore(chart),
		deleteForever: (chart) => setDialog({ kind: 'delete', chart }),
	};
	const closeDialog = (): void => setDialog(null);
	const isFirstVisit = !place.bin && everything.data?.length === 0;
	const Charts = layout === 'grid' ? ChartGrid : ChartRows;

	return (
		<div className={styles.page}>
			<Sidebar
				place={place}
				folders={folders}
				chartCount={everything.data?.length ?? null}
				binCount={bin.data?.length ?? null}
			/>
			<main ref={main} className={styles.main}>
				<Toolbar
					view={view}
					folders={folders}
					isFirstVisit={isFirstVisit}
					creating={actions.creating}
					onCreate={() => void actions.create()}
					onImport={() => imports.open()}
				/>
				{listed.isError && listed.data && (
					<p role="status" className={styles.stale}>
						{userMessageFor(listed.error)} This list may be out of date.
					</p>
				)}
				{listed.isPending ? (
					<LoadingCharts />
				) : !listed.data ? (
					<PageMessage
						title="Your charts did not load"
						actions={<Button onClick={() => void listed.refetch()}>Try again</Button>}
					>
						<p>{userMessageFor(listed.error)}</p>
					</PageMessage>
				) : isFirstVisit ? (
					<FirstVisit
						creating={actions.creating}
						onCreate={() => void actions.create()}
						onImport={() => imports.open()}
					/>
				) : charts.length > 0 ? (
					<Charts charts={charts} actions={itemActions} />
				) : query ? (
					<PageMessage
						title={`Nothing called ${query}`}
						actions={<Button onClick={() => view.setQuery('')}>Clear search</Button>}
					>
						<p>Search looks at chart titles and folder names in {placeName(place)}.</p>
					</PageMessage>
				) : place.bin ? (
					<PageMessage title="The bin is empty">
						<p>Charts you move here stay until you restore them or delete them for good.</p>
					</PageMessage>
				) : (
					<PageMessage
						title="This folder is empty"
						actions={<Button onClick={() => void actions.create()}>New chart in {folder}</Button>}
					>
						<p>A folder with nothing in it goes away by itself.</p>
					</PageMessage>
				)}
			</main>

			<DropZone
				canDrop={dialog === null && imports.state.step !== 'working'}
				onFiles={imports.importFiles}
			/>
			<ImportDialog imports={imports} />
			{dialog?.kind === 'rename' && <RenameDialog chart={dialog.chart} onClose={closeDialog} />}
			{dialog?.kind === 'move' && (
				<MoveDialog chart={dialog.chart} folders={folders} onClose={closeDialog} />
			)}
			{dialog?.kind === 'delete' && (
				<ConfirmDialog
					title="Delete for good?"
					confirmLabel="Delete for good"
					onConfirm={() => deleteForever.mutateAsync(dialog.chart.id)}
					onClose={closeDialog}
				>
					<p>
						<strong>{dialog.chart.title}</strong> and every saved version of it will be gone. This
						cannot be undone.
					</p>
				</ConfirmDialog>
			)}
		</div>
	);
}

/** Pasting a diagram anywhere on the page starts an import with it. Pass null to stop listening. */
function usePasteToImport(open: ((text: string) => void) | null): void {
	useEffect(() => {
		if (!open) return;
		const paste = (event: ClipboardEvent): void => {
			const target = event.target as HTMLElement;
			if (target.closest('input, textarea, [contenteditable]')) return;
			const text = event.clipboardData?.getData('text/plain') ?? '';
			if (detectImportFormat(text) !== null) open(text);
		};
		window.addEventListener('paste', paste);
		return () => window.removeEventListener('paste', paste);
	}, [open]);
}
