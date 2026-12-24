import type { ChartSummary } from '@chart/contract';

export const ChartOrders = ['edited', 'name'] as const;
export type ChartOrder = (typeof ChartOrders)[number];

const names = new Intl.Collator('en-GB', { numeric: true, sensitivity: 'base' });

export interface Folder {
	name: string;
	count: number;
}

/** A folder exists for as long as a chart is in it. */
export function listFolders(charts: readonly ChartSummary[]): Folder[] {
	const counts = new Map<string, number>();
	for (const { folder } of charts) {
		if (folder !== null) counts.set(folder, (counts.get(folder) ?? 0) + 1);
	}
	return [...counts]
		.map(([name, count]) => ({ name, count }))
		.sort((a, b) => names.compare(a.name, b.name));
}

/** Every word has to appear in the title or folder, in any order, ignoring case and accents. */
export function chooseCharts(
	charts: readonly ChartSummary[],
	options: { folder: string | null; query: string; order: ChartOrder },
): ChartSummary[] {
	const words = simplify(options.query).split(/\s+/).filter(Boolean);
	return charts
		.filter((chart) => {
			if (options.folder !== null && chart.folder !== options.folder) return false;
			const text = simplify(`${chart.title} ${chart.folder ?? ''}`);
			return words.every((word) => text.includes(word));
		})
		.sort(
			options.order === 'name'
				? (a, b) => names.compare(a.title, b.title)
				: (a, b) => lastTouched(b) - lastTouched(a),
		);
}

/** In the bin, what matters is when a chart was put there. */
function lastTouched(chart: ChartSummary): number {
	return Date.parse(chart.deletedAt ?? chart.updatedAt);
}

function simplify(text: string): string {
	return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
