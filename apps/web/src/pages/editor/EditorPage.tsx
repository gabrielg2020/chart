import type { Chart } from '@chart/contract';
import { lazy, type ReactElement, Suspense, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { ApiError, userMessageFor } from '../../api/client.ts';
import { useChart, useRestoreFromBin } from '../../api/queries.ts';
import { keepPageWhenSignedOut } from '../../api/signedOut.ts';
import { Button } from '../../components/Button.tsx';
import { LinkButton } from '../../components/LinkButton.tsx';
import { PageMessage } from '../../components/PageMessage.tsx';
import { usePageTitle } from '../usePageTitle.ts';
import { loadChartEditor, preloadChartEditor } from './loadChartEditor.ts';
import { OpeningChart } from './OpeningChart.tsx';

const ChartEditor = lazy(loadChartEditor);

export function EditorPage(): ReactElement {
	const { id = '' } = useParams();
	const chart = useChart(id);
	usePageTitle(chart.data?.title ?? null);

	// Fetch the editor alongside the chart rather than after it.
	useEffect(preloadChartEditor, []);

	if (chart.data?.deletedAt) {
		return <ChartInBin chart={chart.data} onRestored={() => void chart.refetch()} />;
	}
	if (chart.data) return <OpenChart key={id} chart={chart.data} />;
	if (chart.isPending) return <OpeningChart />;

	const missing = chart.error instanceof ApiError && [400, 404].includes(chart.error.status);
	return (
		<main>
			<PageMessage
				wholePage
				title={missing ? 'This chart is not here' : 'The chart did not open'}
				actions={
					<>
						{!missing && (
							<Button variant="primary" onClick={() => void chart.refetch()}>
								Try again
							</Button>
						)}
						<LinkButton to="/" variant={missing ? 'primary' : 'secondary'}>
							Go to your charts
						</LinkButton>
					</>
				}
			>
				<p>
					{missing
						? 'It was deleted for good, or the address is mistyped.'
						: userMessageFor(chart.error)}
				</p>
			</PageMessage>
		</main>
	);
}

function ChartInBin({ chart, onRestored }: { chart: Chart; onRestored: () => void }): ReactElement {
	const restore = useRestoreFromBin();
	return (
		<main>
			<PageMessage
				wholePage
				title={`${chart.title} is in the bin`}
				actions={
					<>
						<Button
							variant="primary"
							disabled={restore.isPending}
							onClick={() => restore.mutate(chart.id, { onSuccess: onRestored })}
						>
							Restore and open
						</Button>
						<LinkButton to="/">Go to your charts</LinkButton>
					</>
				}
			>
				<p>{restore.isError ? userMessageFor(restore.error) : 'Restore it to carry on drawing.'}</p>
			</PageMessage>
		</main>
	);
}

/** Hands the editor the chart as it was when opened. From there the editor keeps its own copy. */
function OpenChart({ chart }: { chart: Chart }): ReactElement {
	const [opened] = useState(chart);
	useEffect(keepPageWhenSignedOut, []);
	return (
		<Suspense fallback={<OpeningChart />}>
			<ChartEditor chart={opened} />
		</Suspense>
	);
}
