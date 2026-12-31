import { applyOperations, diffDocuments, type Page } from '@chart/diagram';
import { z } from 'zod';
import { layoutPage } from '../../services/layout.ts';
import { describeResult } from '../describe.ts';
import { ChartIdField, DirectionField, PageField, PictureField, SpacingField } from '../fields.ts';
import { changeChart, defineTool, findPage, openChart } from '../tool.ts';

function hadOwnRoutes(page: Page): boolean {
	return Object.values(page.edges).some(
		({ source, target, waypoints }) =>
			waypoints.length > 0 ||
			[source, target].some((end) => end.type === 'node' && end.side !== 'auto'),
	);
}

export const TidyChartTool = defineTool({
	name: 'tidy_chart',
	title: 'Tidy up a page',
	description:
		'Lays out a whole page again, moving every shape and choosing again where lines leave and arrive. Good after building a page up in several steps. Do not use it on a page the owner has arranged by hand unless they ask.',
	writes: true,
	destructive: true,
	input: z.object({
		chartId: ChartIdField,
		page: PageField,
		direction: DirectionField.default('right'),
		spacing: SpacingField,
		picture: PictureField,
	}),
	async run({ chartId, page, direction, spacing, picture }, context) {
		const before = openChart(context, chartId).document;
		const target = findPage(openChart(context, chartId), page);
		const tidied = await layoutPage(target, { direction, spacing });
		const changes = diffDocuments(before, {
			...before,
			pages: before.pages.map((each) => (each.id === target.id ? tidied : each)),
		});
		const { chart, saved } = changeChart(context, chartId, (document) =>
			applyOperations(document, changes),
		);
		const name = findPage(chart, target.id).name;
		const summary = [
			`Tidied page ${JSON.stringify(name)}.`,
			...(hadOwnRoutes(target) ? ['Sides and bends that lines had were chosen again.'] : []),
			...saved,
		].join(' ');
		return describeResult(summary, chart, target.id, context, { picture });
	},
});
