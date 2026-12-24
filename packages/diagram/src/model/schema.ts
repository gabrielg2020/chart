import { z } from 'zod';

export const CurrentDocumentVersion = 1;

export const Limits = {
	pages: 50,
	nodesPerPage: 2_000,
	edgesPerPage: 4_000,
	operationsPerBatch: 10_000,
	textLength: 5_000,
	notesLength: 20_000,
	properties: 50,
} as const;

/** Colour names that adapt to a light or dark canvas. A hex value never adapts. */
export const PaletteNames = [
	'default',
	'grey',
	'red',
	'orange',
	'yellow',
	'green',
	'teal',
	'blue',
	'purple',
	'pink',
] as const;
export type PaletteName = (typeof PaletteNames)[number];

export const IdSchema = z
	.string()
	.regex(/^[A-Za-z0-9_-]{1,64}$/, 'Use letters, numbers, - and _')
	// Shapes are kept in plain objects by id, where a name such as `constructor` already means something.
	.refine((id) => !(id in Object.prototype), 'Choose another id');
export type Id = z.infer<typeof IdSchema>;

const coordinate = z.number().min(-1_000_000).max(1_000_000);
const size = z.number().min(1).max(100_000);
const zIndex = z.number().min(-1e9).max(1e9);

export const PointSchema = z.object({ x: coordinate, y: coordinate });
export type Point = z.infer<typeof PointSchema>;

export const ColourSchema = z.union([
	z.enum(PaletteNames),
	z.literal('none'),
	z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a palette name, none, or a colour such as #1a2b3c'),
]);
export type Colour = z.infer<typeof ColourSchema>;

export const StrokeStyles = ['solid', 'dashed', 'dotted'] as const;
export type StrokeStyle = (typeof StrokeStyles)[number];

const nodeStyleFields = {
	fill: ColourSchema,
	stroke: ColourSchema,
	strokeWidth: z.number().min(0).max(20),
	strokeStyle: z.enum(StrokeStyles),
	textColour: ColourSchema,
	fontSize: z.number().min(6).max(200),
	bold: z.boolean(),
	italic: z.boolean(),
	align: z.enum(['left', 'centre', 'right']),
	verticalAlign: z.enum(['top', 'middle', 'bottom']),
	cornerRadius: z.number().min(0).max(200),
	opacity: z.number().min(0).max(1),
};
/** Every field is optional: a missing one means the default for the shape and theme. */
export const NodeStyleSchema = z.object(nodeStyleFields).partial();
export type NodeStyle = z.infer<typeof NodeStyleSchema>;

const edgeStyleFields = {
	stroke: ColourSchema,
	strokeWidth: z.number().min(0.5).max(20),
	strokeStyle: z.enum(StrokeStyles),
	textColour: ColourSchema,
	fontSize: z.number().min(6).max(200),
	bold: z.boolean(),
	italic: z.boolean(),
	opacity: z.number().min(0).max(1),
};
export const EdgeStyleSchema = z.object(edgeStyleFields).partial();
export type EdgeStyle = z.infer<typeof EdgeStyleSchema>;

export const LinkSchema = z
	.string()
	.max(2_000)
	.regex(/^(https?:\/\/|mailto:)\S+$/i, 'Links must start with http://, https:// or mailto:');

const propertyName = z.string().min(1).max(100);
const propertyValue = z.string().max(2_000);

const nodeFields = {
	shape: z.string().min(1).max(100),
	x: coordinate,
	y: coordinate,
	width: size,
	height: size,
	text: z.string().max(Limits.textLength),
	parentId: IdSchema.nullable(),
	groupId: IdSchema.nullable(),
	z: zIndex,
	locked: z.boolean(),
	notes: z.string().max(Limits.notesLength),
	link: LinkSchema.nullable(),
};

export const ChartNodeSchema = z.object({
	id: IdSchema,
	...nodeFields,
	style: NodeStyleSchema,
	properties: z.record(propertyName, propertyValue),
});
export type ChartNode = z.infer<typeof ChartNodeSchema>;

export const Sides = ['top', 'right', 'bottom', 'left'] as const;
export type Side = (typeof Sides)[number];

export const EndpointSchema = z.discriminatedUnion('type', [
	z.object({
		type: z.literal('node'),
		nodeId: IdSchema,
		/** `auto` lets the router pick the side that gives the cleanest line. */
		side: z.enum([...Sides, 'auto']),
		/** How far along the side, 0 to 1 from its top or left end. Null spreads lines evenly. */
		offset: z.number().min(0).max(1).nullable(),
	}),
	z.object({ type: z.literal('point'), x: coordinate, y: coordinate }),
]);
export type Endpoint = z.infer<typeof EndpointSchema>;

export const RoutingStyles = ['orthogonal', 'straight', 'curved'] as const;
export type RoutingStyle = (typeof RoutingStyles)[number];

export const Markers = [
	'none',
	'arrow',
	'open-arrow',
	'circle',
	'open-circle',
	'diamond',
	'open-diamond',
	'triangle',
	'one',
	'many',
	'zero-or-one',
	'one-or-many',
	'zero-or-many',
] as const;
export type Marker = (typeof Markers)[number];

const edgeFields = {
	source: EndpointSchema,
	target: EndpointSchema,
	routing: z.enum(RoutingStyles),
	/** Bends set by hand, in order from source to target. Empty means routed automatically. */
	waypoints: z.array(PointSchema).max(200),
	text: z.string().max(Limits.textLength),
	/** Where the text sits along the line, 0 at the source and 1 at the target. Null picks a clear spot. */
	labelPosition: z.number().min(0).max(1).nullable(),
	startMarker: z.enum(Markers),
	endMarker: z.enum(Markers),
	z: zIndex,
	locked: z.boolean(),
	notes: z.string().max(Limits.notesLength),
	link: LinkSchema.nullable(),
};

export const ChartEdgeSchema = z.object({ id: IdSchema, ...edgeFields, style: EdgeStyleSchema });
export type ChartEdge = z.infer<typeof ChartEdgeSchema>;

const pageName = z.string().trim().min(1).max(100);

export const PageSchema = z.object({
	id: IdSchema,
	name: pageName,
	nodes: z
		.record(IdSchema, ChartNodeSchema)
		.refine((nodes) => Object.keys(nodes).length <= Limits.nodesPerPage, 'Too many shapes'),
	edges: z
		.record(IdSchema, ChartEdgeSchema)
		.refine((edges) => Object.keys(edges).length <= Limits.edgesPerPage, 'Too many lines'),
});
export type Page = z.infer<typeof PageSchema>;

export const ChartDocumentSchema = z.object({
	version: z.literal(CurrentDocumentVersion),
	pages: z.array(PageSchema).min(1).max(Limits.pages),
});
export type ChartDocument = z.infer<typeof ChartDocumentSchema>;

/** Turns every field into an optional one that null removes. */
function clearable<Fields extends Record<string, z.ZodType>>(
	fields: Fields,
): z.ZodObject<{ [Key in keyof Fields]: z.ZodOptional<z.ZodNullable<Fields[Key]>> }> {
	return z.object(
		Object.fromEntries(
			Object.entries(fields).map(([key, field]) => [key, field.nullable().optional()]),
		) as { [Key in keyof Fields]: z.ZodOptional<z.ZodNullable<Fields[Key]>> },
	);
}

export const NodePatchSchema = z
	.object(nodeFields)
	.partial()
	.extend({
		style: clearable(nodeStyleFields).optional(),
		properties: z.record(propertyName, propertyValue.nullable()).optional(),
	});
export type NodePatch = z.infer<typeof NodePatchSchema>;

export const EdgePatchSchema = z
	.object(edgeFields)
	.partial()
	.extend({ style: clearable(edgeStyleFields).optional() });
export type EdgePatch = z.infer<typeof EdgePatchSchema>;

const pageIndex = z.number().int().min(0).max(Limits.pages);

export const OperationSchema = z.discriminatedUnion('type', [
	z.object({ type: z.literal('putNode'), pageId: IdSchema, node: ChartNodeSchema }),
	z.object({
		type: z.literal('patchNode'),
		pageId: IdSchema,
		id: IdSchema,
		patch: NodePatchSchema,
	}),
	z.object({ type: z.literal('removeNode'), pageId: IdSchema, id: IdSchema }),
	z.object({ type: z.literal('putEdge'), pageId: IdSchema, edge: ChartEdgeSchema }),
	z.object({
		type: z.literal('patchEdge'),
		pageId: IdSchema,
		id: IdSchema,
		patch: EdgePatchSchema,
	}),
	z.object({ type: z.literal('removeEdge'), pageId: IdSchema, id: IdSchema }),
	z.object({ type: z.literal('putPage'), page: PageSchema, index: pageIndex }),
	z.object({ type: z.literal('patchPage'), pageId: IdSchema, name: pageName }),
	z.object({ type: z.literal('movePage'), pageId: IdSchema, index: pageIndex }),
	z.object({ type: z.literal('removePage'), pageId: IdSchema }),
]);
export type Operation = z.infer<typeof OperationSchema>;
