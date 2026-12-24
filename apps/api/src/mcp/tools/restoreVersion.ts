import { IdSchema, type Page } from '@chart/diagram';
import { z } from 'zod';
import { describeResult } from '../describe.ts';
import { ChartIdField, PictureField } from '../fields.ts';
import { defineTool } from '../tool.ts';

export const RestoreVersionTool = defineTool({
	name: 'restore_version',
	title: 'Go back to an earlier version',
	description:
		'Puts a chart back to a saved version. What it replaces is saved as a version first, so this can be reversed.',
	writes: true,
	destructive: true,
	input: z.object({
		chartId: ChartIdField,
		versionId: IdSchema.describe('From list_versions'),
		picture: PictureField,
	}),
	run({ chartId, versionId, picture }, context) {
		const chart = context.charts.restoreVersion(chartId, versionId, context.actor);
		return describeResult(
			`Put ${JSON.stringify(chart.title)} back to an earlier version.`,
			chart,
			(chart.document.pages[0] as Page).id,
			context,
			{ picture },
		);
	},
});
