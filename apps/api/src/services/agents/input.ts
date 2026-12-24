import {
	type Colour,
	IdSchema,
	Limits,
	LinkSchema,
	Markers,
	PaletteNames,
	RoutingStyles,
	Sides,
	StrokeStyles,
} from '@chart/diagram';
import { z } from 'zod';

/** Friendlier than the stored model: most fields can be left out and American spelling is understood. */

/**
 * What an agent is told about each field is in its context for as long as it works, and there are ten
 * colours in edit_chart alone. One pattern says what `ColourSchema` does in a third of the space.
 */
const colour = z
	.string()
	.regex(
		new RegExp(`^(${PaletteNames.join('|')}|none|#[0-9a-fA-F]{6})$`),
		`Use ${PaletteNames.join(', ')}, none, or a colour such as #1a2b3c`,
	)
	.transform((value) => value as Colour)
	.nullable()
	.optional();
const styleHint = 'Null puts a field back to its default';
const opacity = z.number().min(0).max(1).nullable().optional();

const shapeStyleFields = {
	fill: colour,
	stroke: colour,
	strokeWidth: z.number().min(0).max(20).nullable().optional(),
	strokeStyle: z.enum(StrokeStyles).nullable().optional(),
	textColour: colour,
	fontSize: z.number().min(6).max(200).nullable().optional(),
	bold: z.boolean().nullable().optional(),
	italic: z.boolean().nullable().optional(),
	align: z.enum(['left', 'centre', 'center', 'right']).nullable().optional(),
	verticalAlign: z.enum(['top', 'middle', 'bottom']).nullable().optional(),
	cornerRadius: z.number().min(0).max(200).nullable().optional(),
	opacity,
};
export const ShapeStyleInputSchema = z.strictObject(shapeStyleFields);
export type ShapeStyleInput = z.infer<typeof ShapeStyleInputSchema>;

export const LineStyleInputSchema = z.strictObject({
	stroke: colour,
	strokeWidth: z.number().min(0.5).max(20).nullable().optional(),
	strokeStyle: z.enum(StrokeStyles).nullable().optional(),
	textColour: colour,
	fontSize: z.number().min(6).max(200).nullable().optional(),
	bold: z.boolean().nullable().optional(),
	italic: z.boolean().nullable().optional(),
	opacity,
});

const coordinate = z.number().min(-1_000_000).max(1_000_000);
const size = z.number().min(8).max(100_000);
const text = z.string().max(Limits.textLength);
const notes = z.string().max(Limits.notesLength);
const properties = z.record(z.string().min(1).max(100), z.string().max(2_000).nullable());

export const NewShapeSchema = z.strictObject({
	id: IdSchema.optional().describe(
		'An id you choose, such as "api", so lines and containers can refer to it. One is made if left out',
	),
	shape: z.string().max(100).describe('Shape id from search_shapes, such as aws.lambda'),
	text: text
		.optional()
		.describe(
			'Label. Use \\n for a second line, such as "Lambda\\norders-api". Defaults to the shape name',
		),
	inside: IdSchema.nullable().optional().describe('Id of the container it sits in'),
	x: coordinate
		.optional()
		.describe('Left edge, on the page. Leave x and y out to have it placed for you'),
	y: coordinate.optional(),
	width: size.optional(),
	height: size.optional(),
	style: ShapeStyleInputSchema.optional(),
	notes: notes.optional().describe('Longer detail, shown when the shape is selected'),
	link: LinkSchema.optional(),
	properties: properties
		.optional()
		.describe('Facts as name and value, such as {"region": "eu-west-1"}'),
});
export type NewShape = z.infer<typeof NewShapeSchema>;

export const ShapeChangeSchema = z.strictObject({
	id: IdSchema,
	shape: z.string().max(100).optional(),
	text: text.optional(),
	inside: IdSchema.nullable().optional().describe('Container to move it into, or null for none'),
	x: coordinate
		.optional()
		.describe(
			'Left edge, on the page. A container takes what is inside along. To place something in it as well, list that after the container',
		),
	y: coordinate.optional(),
	width: size.optional(),
	height: size.optional(),
	style: ShapeStyleInputSchema.optional().describe(styleHint),
	notes: notes.optional(),
	link: LinkSchema.nullable().optional(),
	properties: properties.optional().describe('Merged with what is there. Null removes one'),
});
export type ShapeChange = z.infer<typeof ShapeChangeSchema>;

const side = z.enum([...Sides, 'auto']);
const lineFields = {
	text: text.optional().describe('Short label on the line, such as "reads" or "HTTPS"'),
	labelPosition: z
		.number()
		.min(0)
		.max(1)
		.nullable()
		.optional()
		.describe(
			'Place of the text, from 0 at the start to 1 at the end. Leave out to have a clear one found',
		),
	fromSide: side.optional().describe('Leave out unless a line must use a certain side'),
	toSide: side.optional(),
	routing: z.enum(RoutingStyles).optional(),
	startMarker: z.enum(Markers).optional(),
	endMarker: z.enum(Markers).optional().describe('Defaults to arrow'),
	style: LineStyleInputSchema.optional().describe(
		'Dashed suits supporting links, such as a certificate',
	),
	notes: notes.optional(),
};

export const NewLineSchema = z.strictObject({
	id: IdSchema.optional().describe('An id you choose, to change the line by later'),
	from: IdSchema.describe('Id of the shape it starts at'),
	to: IdSchema.describe('Id of the shape it ends at'),
	...lineFields,
	link: LinkSchema.optional(),
});
export type NewLine = z.infer<typeof NewLineSchema>;

export const LineChangeSchema = z.strictObject({
	id: IdSchema,
	from: IdSchema.optional(),
	to: IdSchema.optional(),
	...lineFields,
	style: LineStyleInputSchema.optional().describe(styleHint),
	link: LinkSchema.nullable().optional(),
	resetRoute: z
		.boolean()
		.optional()
		.describe('Forget bends, sides and a label position that were set by hand'),
});
export type LineChange = z.infer<typeof LineChangeSchema>;

/** Applied in order, once everything else in the request is in place. */
export const ArrangementSchema = z
	.strictObject({
		shapes: z.array(IdSchema).min(2).max(200),
		align: z
			.enum(['left', 'centre', 'center', 'right', 'top', 'middle', 'bottom'])
			.optional()
			.describe('middle puts them in a row, centre in a column'),
		distribute: z
			.enum(['horizontal', 'vertical'])
			.optional()
			.describe('Even gaps between the two outer ones, which stay put'),
	})
	.refine(({ align, distribute }) => align !== undefined || distribute !== undefined, {
		error: 'Say how to arrange them, with align, distribute or both',
	});
export type Arrangement = z.infer<typeof ArrangementSchema>;

const maximumItems = 500;

export const PageEditSchema = z.object({
	addShapes: z.array(NewShapeSchema).max(maximumItems).default([]),
	updateShapes: z.array(ShapeChangeSchema).max(maximumItems).default([]),
	addLines: z.array(NewLineSchema).max(maximumItems).default([]),
	updateLines: z.array(LineChangeSchema).max(maximumItems).default([]),
	remove: z
		.array(IdSchema)
		.max(maximumItems)
		.default([])
		.describe('Ids of shapes and lines. Removing a container removes what is inside it'),
	arrange: z
		.array(ArrangementSchema)
		.max(maximumItems)
		.default([])
		.describe(
			'Lines shapes up and spaces them evenly, so you need not work out positions. Done last, in order',
		),
});
export type PageEdit = z.infer<typeof PageEditSchema>;
