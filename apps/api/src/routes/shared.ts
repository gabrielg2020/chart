import { ExportQuerySchema, type SharedChart } from '@chart/contract';
import { Hono } from 'hono';
import { clientAddress } from '../middleware/clientAddress.ts';
import type { ChartService } from '../services/charts.ts';
import type { PictureService } from '../services/pictures.ts';
import { sendFile } from './files.ts';
import { readQuery } from './request.ts';

const drawingsForEachAddress = 2;

export interface SharedRoutesOptions {
	charts: ChartService;
	/** Must not be the one the owner's pictures come from. */
	pictures: PictureService;
	trustProxy: boolean;
}

/** The only charts anyone can see without signing in, and only with a link that still works. */
export function sharedRoutes({ charts, pictures, trustProxy }: SharedRoutesOptions): Hono {
	const app = new Hono();
	app.get('/api/shared/:token', (c) => c.json<SharedChart>(charts.getShared(c.req.param('token'))));
	app.get('/api/shared/:token/export', async (c) => {
		const query = readQuery(c, ExportQuerySchema);
		const chart = charts.get(charts.findSharedId(c.req.param('token')));
		const visitor = {
			name: clientAddress(c, trustProxy),
			limit: drawingsForEachAddress,
			signal: c.req.raw.signal,
		};
		return sendFile(c, await pictures.export(chart, query, visitor));
	});
	return app;
}
