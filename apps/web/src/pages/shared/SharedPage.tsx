import type { Chart, SharedChart } from '@chart/contract';
import { lazy, type ReactElement, Suspense, useEffect, useMemo } from 'react';
import { useParams } from 'react-router';
import { ApiError, userMessageFor } from '../../api/client.ts';
import { useSharedChart } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { PageMessage } from '../../components/PageMessage.tsx';
import { loadChartEditor, preloadChartEditor } from '../editor/loadChartEditor.ts';
import { OpeningChart } from '../editor/OpeningChart.tsx';
import { usePageTitle } from '../usePageTitle.ts';

const ChartEditor = lazy(loadChartEditor);

/**
 * A link gives away the drawing and its title, nothing else, so the rest is filled in here. The link's
 * token stands in for the id, because that is what exports of a shared chart are addressed by.
 */
function asChart(token: string, { title, updatedAt, document }: SharedChart): Chart {
	const count = (kind: 'nodes' | 'edges'): number =>
		document.pages.reduce((total, page) => total + Object.keys(page[kind]).length, 0);
	return {
		id: token,
		title,
		folder: null,
		revision: 0,
		nodeCount: count('nodes'),
		edgeCount: count('edges'),
		createdAt: updatedAt,
		updatedAt,
		deletedAt: null,
		lastEditedBy: { kind: 'owner', name: 'You' },
		shared: true,
		document,
	};
}

export function SharedPage(): ReactElement {
	const { token = '' } = useParams();
	const shared = useSharedChart(token);
	const chart = useMemo(() => shared.data && asChart(token, shared.data), [token, shared.data]);
	usePageTitle(chart?.title ?? null);
	useEffect(preloadChartEditor, []);

	if (chart) {
		return (
			<Suspense fallback={<OpeningChart />}>
				<ChartEditor key={token} chart={chart} readOnly />
			</Suspense>
		);
	}
	if (shared.isPending) return <OpeningChart />;

	const gone = shared.error instanceof ApiError && [400, 404, 410].includes(shared.error.status);
	return (
		<main>
			<PageMessage
				wholePage
				title={gone ? 'This link does not work' : 'The chart did not open'}
				actions={
					!gone && (
						<Button variant="primary" onClick={() => void shared.refetch()}>
							Try again
						</Button>
					)
				}
			>
				<p>
					{gone
						? 'The owner may have stopped sharing the chart. Ask them for a new link.'
						: userMessageFor(shared.error)}
				</p>
			</PageMessage>
		</main>
	);
}
