import {
	ApplyOperationsRequestSchema,
	type ApplyOperationsResponse,
	type Chart,
	type ChartListResponseSchema,
	type ChartSummary,
	CreateChartRequestSchema,
	CreateVersionRequestSchema,
	ExportQuerySchema,
	ImportRequestSchema,
	type ImportResponse,
	LayoutRequestSchema,
	type LayoutResponse,
	type ShareResponse,
	UpdateChartRequestSchema,
	type Version,
	type VersionDetail,
	type VersionListResponseSchema,
} from '@chart/contract';
import { type Context, Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import type { OwnerEnv } from '../middleware/access.ts';
import type { AccessService } from '../services/access/index.ts';
import { type ChartService, Owner } from '../services/charts.ts';
import { readImport } from '../services/imports.ts';
import { layoutPage } from '../services/layout.ts';
import type { Asker } from '../services/pictures/PictureQueue.ts';
import type { PictureService } from '../services/pictures.ts';
import { sendChartEvents } from './eventStream.ts';
import { sendFile } from './files.ts';
import { readBody, readQuery } from './request.ts';

const ListQuerySchema = z.object({ bin: z.enum(['true', 'false']).default('false') });
const ThumbnailQuerySchema = z.object({
	theme: z.enum(['light', 'dark']).default('light'),
	v: z.coerce.number().int().min(0).optional(),
});

const forEver = 'private, max-age=31536000, immutable';
const usualHeartbeatInMs = 20_000;

/** The owner may have as many thumbnails on the way as there are charts. */
function ownerAsking(c: Context): Asker {
	return { name: 'owner', limit: Number.POSITIVE_INFINITY, signal: c.req.raw.signal };
}

export interface ChartRoutesOptions {
	charts: ChartService;
	pictures: PictureService;
	access: AccessService;
	/** Cloudflare drops a connection that has been quiet for about 100 seconds. */
	heartbeatInMs?: number | undefined;
	stopping?: AbortSignal | undefined;
}

export function chartRoutes({
	charts,
	pictures,
	access,
	heartbeatInMs = usualHeartbeatInMs,
	stopping,
}: ChartRoutesOptions): Hono<OwnerEnv> {
	const app = new Hono<OwnerEnv>();

	app.get('/api/charts', (c) => {
		const { bin } = readQuery(c, ListQuerySchema);
		return c.json<z.infer<typeof ChartListResponseSchema>>({
			charts: charts.list({ bin: bin === 'true' }),
		});
	});
	app.post('/api/charts', async (c) => {
		const { document, ...details } = await readBody(c, CreateChartRequestSchema);
		return c.json<Chart>(charts.create({ ...details, ...(document && { document }) }, Owner), 201);
	});
	app.get('/api/charts/:id', (c) => c.json<Chart>(charts.get(c.req.param('id'))));
	app.patch('/api/charts/:id', async (c) => {
		const changes = await readBody(c, UpdateChartRequestSchema);
		return c.json<ChartSummary>(charts.updateDetails(c.req.param('id'), changes));
	});
	app.delete('/api/charts/:id', (c) => {
		charts.moveToBin(c.req.param('id'));
		return c.body(null, 204);
	});
	app.post('/api/charts/:id/restore', (c) =>
		c.json<ChartSummary>(charts.restoreFromBin(c.req.param('id'))),
	);
	app.delete('/api/charts/:id/forever', (c) => {
		charts.deleteForever(c.req.param('id'));
		return c.body(null, 204);
	});
	app.post('/api/charts/:id/duplicate', (c) => {
		const { document: _document, ...summary } = charts.duplicate(c.req.param('id'));
		return c.json<ChartSummary>(summary, 201);
	});

	app.post('/api/charts/:id/operations', async (c) => {
		const { batchId, operations } = await readBody(c, ApplyOperationsRequestSchema);
		return c.json<ApplyOperationsResponse>(
			charts.apply(c.req.param('id'), batchId, operations, Owner),
		);
	});
	app.get('/api/charts/:id/events', (c) => {
		const id = c.req.param('id');
		charts.getSummary(id);
		c.header('X-Accel-Buffering', 'no');
		// A HEAD request is answered without its body, which would leave a stream nobody can end.
		if (c.req.method === 'HEAD') return c.body(null);
		const sessionId = c.get('sessionId');
		const response = streamSSE(c, (stream) =>
			sendChartEvents(stream, {
				open: (listener) => {
					const close = charts.subscribe(id, listener);
					return { revision: charts.getSummary(id).revision, close };
				},
				isStillAllowed: () => access.sessions.isLive(sessionId),
				heartbeatInMs,
				stopping,
			}),
		);
		response.headers.set('Cache-Control', 'no-store, no-transform');
		return response;
	});

	app.get('/api/charts/:id/versions', (c) =>
		c.json<z.infer<typeof VersionListResponseSchema>>({
			versions: charts.listVersions(c.req.param('id')),
		}),
	);
	app.post('/api/charts/:id/versions', async (c) => {
		const { name } = await readBody(c, CreateVersionRequestSchema);
		return c.json<Version>(charts.saveVersion(c.req.param('id'), name), 201);
	});
	app.get('/api/charts/:id/versions/:versionId', (c) =>
		c.json<VersionDetail>(charts.getVersion(c.req.param('id'), c.req.param('versionId'))),
	);
	app.post('/api/charts/:id/versions/:versionId/restore', (c) => {
		const { document: _document, ...summary } = charts.restoreVersion(
			c.req.param('id'),
			c.req.param('versionId'),
			Owner,
		);
		return c.json<ChartSummary>(summary);
	});

	app.post('/api/charts/:id/share', (c) =>
		c.json<ShareResponse>(charts.share(c.req.param('id')), 201),
	);
	app.delete('/api/charts/:id/share', (c) => {
		charts.stopSharing(c.req.param('id'));
		return c.body(null, 204);
	});

	app.get('/api/charts/:id/thumbnail', async (c) => {
		const { theme, v } = readQuery(c, ThumbnailQuerySchema);
		const chart = charts.get(c.req.param('id'));
		const body = await pictures.thumbnail(chart, theme, ownerAsking(c));
		c.header('Content-Type', 'image/png');
		c.header('Cache-Control', v === chart.revision ? forEver : 'no-store');
		return c.body(body);
	});
	app.get('/api/charts/:id/export', async (c) => {
		const query = readQuery(c, ExportQuerySchema);
		const chart = charts.get(c.req.param('id'));
		return sendFile(c, await pictures.export(chart, query, ownerAsking(c)));
	});

	app.post('/api/layout', async (c) => {
		const { page, ...options } = await readBody(c, LayoutRequestSchema);
		return c.json<LayoutResponse>({ page: await layoutPage(page, options) });
	});
	app.post('/api/import', async (c) => {
		const { format, content, title, folder } = await readBody(c, ImportRequestSchema);
		const { document, warnings } = await readImport(format, content);
		const { document: _document, ...chart } = charts.create({ title, folder, document }, Owner);
		return c.json<ImportResponse>({ chart, warnings }, 201);
	});

	return app;
}
