import { toMermaid } from '@chart/diagram';
import { z } from 'zod';
import { ChartIdField, PageField } from '../fields.ts';
import { defineTool, findPage, openChart } from '../tool.ts';

export const ExportChartTool = defineTool({
	name: 'export_chart',
	title: 'Export a chart as text',
	description:
		'Returns a page as Mermaid, to paste into Markdown, or the whole chart as JSON. For PNG and SVG files, send the owner to the chart, where Export makes them.',
	writes: false,
	input: z.object({
		chartId: ChartIdField,
		page: PageField,
		format: z.enum(['mermaid', 'json']).default('mermaid'),
	}),
	run({ chartId, page, format }, { charts }) {
		const chart = openChart({ charts }, chartId);
		if (format === 'json') return { text: JSON.stringify(chart.document) };
		return { text: toMermaid(findPage(chart, page)) };
	},
});
