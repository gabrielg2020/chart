import type { Page } from '@chart/diagram';
import { z } from 'zod';
import { readImport } from '../../services/imports.ts';
import { describeResult } from '../describe.ts';
import { DirectionField, PictureField } from '../fields.ts';
import { defineTool } from '../tool.ts';

export const ImportChartTool = defineTool({
	name: 'import_chart',
	title: 'Import a diagram',
	description:
		'Makes a new chart from a Mermaid flowchart or entity relationship diagram, or from the XML of a draw.io file.',
	writes: true,
	input: z.object({
		title: z.string().trim().min(1).max(200),
		folder: z.string().trim().min(1).max(100).optional(),
		format: z.enum(['mermaid', 'drawio']),
		content: z.string().min(1).max(2_000_000),
		direction: DirectionField.optional().describe(
			'For Mermaid only, to override its own direction',
		),
		picture: PictureField,
	}),
	async run({ title, folder, format, content, direction, picture }, context) {
		const { document, warnings } = await readImport(format, content, direction);
		const chart = context.charts.create({ title, folder: folder ?? null, document }, context.actor);
		const summary = [`Imported ${JSON.stringify(title)} (id ${chart.id}).`, ...warnings];
		return describeResult(
			summary.join('\n'),
			chart,
			(chart.document.pages[0] as Page).id,
			context,
			{ picture },
		);
	},
});
