import { z } from 'zod';
import { ChartIdField } from '../fields.ts';
import { defineTool } from '../tool.ts';

export const UpdateChartTool = defineTool({
	name: 'update_chart',
	title: 'Rename or move a chart',
	description: 'Changes the title or folder of a chart.',
	writes: true,
	input: z.object({
		chartId: ChartIdField,
		title: z.string().trim().min(1).max(200).optional(),
		folder: z.string().trim().min(1).max(100).nullable().optional().describe('Null for no folder'),
	}),
	run({ chartId, title, folder }, { charts }) {
		const chart = charts.updateDetails(chartId, { title, folder });
		const place = chart.folder ? `in folder ${JSON.stringify(chart.folder)}` : 'in no folder';
		return { text: `The chart is called ${JSON.stringify(chart.title)}, ${place}.` };
	},
});
