import { z } from 'zod';
import { outlineChart } from '../../services/agents/outline.ts';
import { checkPage } from '../../services/agents/pageCheck.ts';
import { ChartIdField, PageField } from '../fields.ts';
import { defineTool, findPage, openChart } from '../tool.ts';

export const GetChartTool = defineTool({
	name: 'get_chart',
	title: 'Read a chart',
	description:
		'Lists every shape and line in a chart with its id, text, position and what it sits inside. Read this before editing a chart you did not just make. Covers every page unless one is named.',
	writes: false,
	input: z.object({ chartId: ChartIdField, page: PageField }),
	run({ chartId, page }, { charts, publicUrl }) {
		const chart = openChart({ charts }, chartId);
		const only = page === undefined ? undefined : findPage(chart, page);
		const problems = (only ? [only] : chart.document.pages).flatMap((each) =>
			checkPage(each).map((problem) => `Page "${each.name}": ${problem}`),
		);
		const notes = problems.length > 0 ? `\n\nWorth fixing:\n${problems.join('\n')}` : '';
		return { text: `${outlineChart(chart, publicUrl, only)}${notes}` };
	},
});
