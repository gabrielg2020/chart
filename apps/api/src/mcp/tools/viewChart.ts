import { IdSchema } from '@chart/diagram';
import { z } from 'zod';
import { ChartIdField, PageField, ThemeField } from '../fields.ts';
import { defineTool, findPage, openChart } from '../tool.ts';

export const ViewChartTool = defineTool({
	name: 'view_chart',
	title: 'See a chart',
	description:
		'Returns a picture of a page exactly as the owner sees it. On a large page, name some shapes in "around" to look closely at that part.',
	writes: false,
	input: z.object({
		chartId: ChartIdField,
		page: PageField,
		around: z.array(IdSchema).max(100).optional().describe('Ids of shapes to zoom in on'),
		theme: ThemeField,
	}),
	async run({ chartId, page, around, theme }, { charts, drawPicture }) {
		const chart = openChart({ charts }, chartId);
		const found = findPage(chart, page);
		return {
			text: `${JSON.stringify(chart.title)}, page ${JSON.stringify(found.name)}`,
			picture: await drawPicture(found, around ? { theme, around } : { theme }),
		};
	},
});
