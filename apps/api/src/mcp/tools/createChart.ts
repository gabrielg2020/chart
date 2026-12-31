import { isContainerShape } from '@chart/catalogue';
import { createDocument, createPage } from '@chart/diagram';
import { z } from 'zod';
import { NewLineSchema, NewShapeSchema } from '../../services/agents/input.ts';
import { editPage } from '../../services/agents/pageEdit.ts';
import { layoutPage } from '../../services/layout.ts';
import { describeResult } from '../describe.ts';
import { DirectionField, PictureField, SpacingField } from '../fields.ts';
import { defineTool } from '../tool.ts';

const maximumItems = 500;

export const CreateChartTool = defineTool({
	name: 'create_chart',
	title: 'Create a chart',
	description:
		'Makes a new chart from shapes and lines. Leave out positions and it is laid out for you, which is nearly always best. Put services inside containers (region, VPC, subnet, project) with "inside". Returns the chart id, its address and a picture.',
	writes: true,
	input: z.object({
		title: z.string().trim().min(1).max(200),
		folder: z.string().trim().min(1).max(100).optional().describe('Made if it does not exist'),
		shapes: z.array(NewShapeSchema).max(maximumItems).default([]),
		lines: z.array(NewLineSchema).max(maximumItems).default([]),
		direction: DirectionField.default('right'),
		spacing: SpacingField,
		picture: PictureField,
	}),
	async run({ title, folder, shapes, lines, direction, spacing, picture }, context) {
		const request = {
			addShapes: shapes,
			addLines: lines,
			updateShapes: [],
			updateLines: [],
			remove: [],
			arrange: [],
		};
		const placedByHand = shapes.some(
			(shape) => shape.x !== undefined && shape.y !== undefined && !isContainerShape(shape.shape),
		);
		const result = editPage(createPage(), request, { placeNewShapes: placedByHand });
		const page =
			placedByHand || shapes.length === 0
				? result.page
				: await layoutPage(result.page, { direction, spacing, keepsSides: true });
		const chart = context.charts.create(
			{ title, folder: folder ?? null, document: createDocument([page]) },
			context.actor,
		);
		return describeResult(
			`Created ${JSON.stringify(title)} (id ${chart.id}).`,
			chart,
			page.id,
			context,
			{
				picture: picture && shapes.length > 0,
				result: { ...result, page },
			},
		);
	},
});
