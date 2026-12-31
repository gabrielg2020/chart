import { z } from 'zod';
import { PageEditSchema } from '../../services/agents/input.ts';
import { editPage, type PageEditResult } from '../../services/agents/pageEdit.ts';
import { InvalidRequestError } from '../../utils/errors.ts';
import { describeResult } from '../describe.ts';
import { ChartIdField, PageField, PictureField } from '../fields.ts';
import { changeChart, countOf, defineTool, findPage, openChart } from '../tool.ts';

export const EditChartTool = defineTool({
	name: 'edit_chart',
	title: 'Edit a chart',
	description:
		'Adds, changes and removes shapes and lines on one page, all in one step the owner can undo. Either all of it is done or none of it. Only send what changes. New shapes without a position are put in free space beside what they join, and nothing else moves. The owner may have the chart open and will see this happen live.',
	writes: true,
	destructive: true,
	input: z.object({
		chartId: ChartIdField,
		page: PageField,
		...PageEditSchema.shape,
		picture: PictureField,
	}),
	async run({ chartId, page, picture, ...edit }, context) {
		const total = Object.values(edit).reduce((sum, items) => sum + items.length, 0);
		if (total === 0) {
			throw new InvalidRequestError('Empty edit', 'There is nothing to change in that request.');
		}
		const pageId = findPage(openChart(context, chartId), page).id;
		let result: PageEditResult | undefined;
		const { chart, saved } = changeChart(context, chartId, (document) => ({
			...document,
			pages: document.pages.map((each) => {
				if (each.id !== pageId) return each;
				result = editPage(each, edit, { placeNewShapes: true });
				return result.page;
			}),
		}));
		const changed = edit.updateShapes.length + edit.updateLines.length;
		const summary = [
			`Edited ${JSON.stringify(chart.title)}.`,
			...(changed > 0 ? [`Changed ${countOf(changed, 'thing')}.`] : []),
			...(edit.remove.length > 0 ? [`Removed ${countOf(edit.remove.length, 'thing')}.`] : []),
			...saved,
		].join(' ');
		return describeResult(summary, chart, pageId, context, {
			picture,
			...(result ? { result } : {}),
		});
	},
});
