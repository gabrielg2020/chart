import type { ChartSummary } from '@chart/contract';
import { useNavigate } from 'react-router';
import { userMessageFor } from '../../api/client.ts';
import {
	useCreateChart,
	useDuplicateChart,
	useMoveToBin,
	useRestoreFromBin,
} from '../../api/queries.ts';
import { showToast } from '../../components/toasts.ts';

export interface ChartActions {
	create: () => Promise<void>;
	creating: boolean;
	duplicate: (chart: ChartSummary) => Promise<void>;
	moveToBin: (chart: ChartSummary) => Promise<void>;
	restore: (chart: ChartSummary) => Promise<void>;
}

async function reportProblems(action: () => Promise<void>): Promise<void> {
	try {
		await action();
	} catch (error) {
		showToast(userMessageFor(error), { tone: 'problem' });
	}
}

/** Everything that happens straight away, without a dialog. */
export function useChartActions(folder: string | null): ChartActions {
	const navigate = useNavigate();
	const createChart = useCreateChart();
	const duplicateChart = useDuplicateChart();
	const moveToBin = useMoveToBin();
	const restoreFromBin = useRestoreFromBin();

	const restore = (chart: ChartSummary): Promise<void> =>
		reportProblems(() => restoreFromBin.mutateAsync(chart.id));

	return {
		creating: createChart.isPending,
		create: () =>
			reportProblems(async () => {
				const chart = await createChart.mutateAsync({ folder });
				await navigate(`/charts/${chart.id}`);
			}),
		duplicate: (chart) =>
			reportProblems(async () => {
				const copy = await duplicateChart.mutateAsync(chart.id);
				showToast(`Made a copy called ${copy.title}`, {
					action: { label: 'Open', onSelect: () => void navigate(`/charts/${copy.id}`) },
				});
			}),
		moveToBin: (chart) =>
			reportProblems(async () => {
				await moveToBin.mutateAsync(chart.id);
				showToast(`Moved ${chart.title} to the bin`, {
					action: { label: 'Undo', onSelect: () => void restore(chart) },
				});
			}),
		restore: (chart) =>
			reportProblems(async () => {
				await restoreFromBin.mutateAsync(chart.id);
				showToast(`Put ${chart.title} back`, {
					action: { label: 'Open', onSelect: () => void navigate(`/charts/${chart.id}`) },
				});
			}),
	};
}
