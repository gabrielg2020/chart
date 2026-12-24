import { z } from 'zod';
import { ChartIdField } from '../fields.ts';
import { defineTool, openChart } from '../tool.ts';

export const DeleteChartTool = defineTool({
	name: 'delete_chart',
	title: 'Move a chart to the bin',
	description:
		'Moves a chart to the bin, where the owner can restore it. Only the owner can delete one for good.',
	writes: true,
	destructive: true,
	input: z.object({ chartId: ChartIdField }),
	run({ chartId }, { charts }) {
		const { title } = openChart({ charts }, chartId);
		charts.moveToBin(chartId);
		return { text: `Moved ${JSON.stringify(title)} to the bin. The owner can restore it there.` };
	},
});
