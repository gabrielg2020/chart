import { ChartDocumentSchema, IdSchema, Limits, OperationSchema, PageSchema } from '@chart/diagram';
import { z } from 'zod';

export const ActorSchema = z.object({
	kind: z.enum(['owner', 'agent']),
	/** The name of the token or connected app, or `You` for the owner. */
	name: z.string(),
});
export type Actor = z.infer<typeof ActorSchema>;

const title = z.string().trim().min(1, 'Give the chart a name').max(200);
const folder = z.string().trim().min(1).max(100).nullable();
const timestamp = z.iso.datetime();

export const ChartSummarySchema = z.object({
	id: IdSchema,
	title,
	folder,
	revision: z.number().int().min(0),
	nodeCount: z.number().int(),
	edgeCount: z.number().int(),
	createdAt: timestamp,
	updatedAt: timestamp,
	/** Set while the chart is in the bin. */
	deletedAt: timestamp.nullable(),
	lastEditedBy: ActorSchema,
	shared: z.boolean(),
});
export type ChartSummary = z.infer<typeof ChartSummarySchema>;

export const ChartSchema = ChartSummarySchema.extend({ document: ChartDocumentSchema });
export type Chart = z.infer<typeof ChartSchema>;

/** GET /api/charts?bin=true */
export const ChartListResponseSchema = z.object({ charts: z.array(ChartSummarySchema) });

/** POST /api/charts */
export const CreateChartRequestSchema = z.object({
	title: title.default('Untitled chart'),
	folder: folder.default(null),
	document: ChartDocumentSchema.optional(),
});
export type CreateChartRequest = z.input<typeof CreateChartRequestSchema>;

/** PATCH /api/charts/:id */
export const UpdateChartRequestSchema = z.object({
	title: title.optional(),
	folder: folder.optional(),
});
export type UpdateChartRequest = z.infer<typeof UpdateChartRequestSchema>;

/** POST /api/charts/:id/operations */
export const ApplyOperationsRequestSchema = z.object({
	/** Made by the sender, so it can recognise its own change when it comes back. Safe to resend. */
	batchId: IdSchema,
	operations: z.array(OperationSchema).min(1).max(Limits.operationsPerBatch),
});
export type ApplyOperationsRequest = z.infer<typeof ApplyOperationsRequestSchema>;

export const ApplyOperationsResponseSchema = z.object({ revision: z.number().int() });
export type ApplyOperationsResponse = z.infer<typeof ApplyOperationsResponseSchema>;

/** Sent by GET /api/charts/:id/events as server-sent events, one JSON object in each. */
export const ChartEventSchema = z.discriminatedUnion('type', [
	/** First event on every connection. A client behind this revision fetches the chart again. */
	z.object({ type: z.literal('ready'), revision: z.number().int() }),
	z.object({
		type: z.literal('operations'),
		revision: z.number().int(),
		batchId: IdSchema,
		actor: ActorSchema,
		operations: z.array(OperationSchema),
	}),
	z.object({ type: z.literal('details'), title, folder }),
	z.object({ type: z.literal('deleted') }),
	/** Back from the bin. */
	z.object({ type: z.literal('restored') }),
]);
export type ChartEvent = z.infer<typeof ChartEventSchema>;

/** GET and POST /api/charts/:id/versions */
export const VersionSchema = z.object({
	id: IdSchema,
	/** Null for one saved automatically. */
	name: z.string().nullable(),
	/** Why an automatic version was saved. */
	reason: z.enum(['manual', 'before-agent', 'periodic', 'before-restore']),
	revision: z.number().int(),
	createdAt: timestamp,
	/** Who had made the changes that this version captures. */
	actor: ActorSchema,
	nodeCount: z.number().int(),
	edgeCount: z.number().int(),
});
export type Version = z.infer<typeof VersionSchema>;
export const VersionListResponseSchema = z.object({ versions: z.array(VersionSchema) });
export const CreateVersionRequestSchema = z.object({ name: z.string().trim().min(1).max(100) });
export type CreateVersionRequest = z.infer<typeof CreateVersionRequestSchema>;
/** GET /api/charts/:id/versions/:versionId */
export const VersionDetailSchema = VersionSchema.extend({ document: ChartDocumentSchema });
export type VersionDetail = z.infer<typeof VersionDetailSchema>;

export const LayoutDirections = ['right', 'down', 'left', 'up'] as const;
export type LayoutDirection = (typeof LayoutDirections)[number];

/** POST /api/layout. Changes nothing stored: the editor saves the result as one undoable step. */
export const LayoutRequestSchema = z.object({
	page: PageSchema,
	direction: z.enum(LayoutDirections).default('right'),
	spacing: z.enum(['compact', 'normal', 'roomy']).default('normal'),
});
export type LayoutRequest = z.input<typeof LayoutRequestSchema>;
export const LayoutResponseSchema = z.object({ page: PageSchema });
export type LayoutResponse = z.infer<typeof LayoutResponseSchema>;

export const ImportFormats = ['drawio', 'mermaid', 'json'] as const;
export type ImportFormat = (typeof ImportFormats)[number];

/** POST /api/import */
export const ImportRequestSchema = z.object({
	format: z.enum(ImportFormats),
	content: z.string().min(1).max(10_000_000),
	title: title.default('Imported chart'),
	folder: folder.default(null),
});
export type ImportRequest = z.input<typeof ImportRequestSchema>;
export const ImportResponseSchema = z.object({
	chart: ChartSummarySchema,
	/** Anything that could not be carried across exactly, in plain English. */
	warnings: z.array(z.string()),
});
export type ImportResponse = z.infer<typeof ImportResponseSchema>;

export const ExportFormats = ['png', 'svg', 'mermaid', 'json'] as const;
export type ExportFormat = (typeof ExportFormats)[number];

/** Only these, so that nobody can ask for endless different pictures of one chart. */
export const ExportScales = [1, 2, 3, 4] as const;

/** A PNG that would have more pixels than this is drawn smaller. Strangers get the lesser share. */
export const ExportPixelLimits = { owner: 40_000_000, shared: 16_000_000 } as const;

/** GET /api/charts/:id/export and GET /api/shared/:token/export */
export const ExportQuerySchema = z.object({
	format: z.enum(ExportFormats),
	/** Defaults to the first page. */
	page: IdSchema.optional(),
	theme: z.enum(['light', 'dark']).default('light'),
	background: z.enum(['solid', 'transparent']).default('solid'),
	/** Pixels per chart unit, for PNG only. */
	scale: z.coerce.number().pipe(z.literal(ExportScales)).default(2),
});
export type ExportQuery = z.input<typeof ExportQuerySchema>;

/** POST /api/charts/:id/share answers with this. DELETE stops sharing and kills the link. */
export const ShareResponseSchema = z.object({ token: z.string(), url: z.url() });
export type ShareResponse = z.infer<typeof ShareResponseSchema>;

/** GET /api/shared/:token, the only chart data available without signing in. */
export const SharedChartSchema = z.object({
	title,
	updatedAt: timestamp,
	document: ChartDocumentSchema,
});
export type SharedChart = z.infer<typeof SharedChartSchema>;
