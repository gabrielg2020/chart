import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	ChartListResponseSchema,
	ChartSchema,
	ChartSummarySchema,
	ErrorResponseSchema,
	ImportResponseSchema,
	LayoutResponseSchema,
	SharedChartSchema,
	ShareResponseSchema,
	VersionDetailSchema,
	VersionListResponseSchema,
	VersionSchema,
} from '@chart/contract';
import { createNode, diffDocuments, type Id, type Operation } from '@chart/diagram';
import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Owner } from '../services/charts.ts';
import { PictureService } from '../services/pictures.ts';
import { createTestApi, type TestApi } from '../testing/api.ts';
import {
	createLargeDocument,
	firstPage,
	shapeTexts,
	TestPublicUrl,
	withShape,
} from '../testing/fixtures.ts';

let api: TestApi;

beforeEach(() => {
	api = createTestApi();
});

afterEach(() => api.connection.close());

async function createChart(body: object = {}): Promise<Id> {
	const response = await api.asOwner('/api/charts', { method: 'POST', body });
	expect(response.status).toBe(201);
	return ChartSchema.parse(await response.json()).id;
}

function addShapeTo(id: Id, text: string): Operation[] {
	const { document } = api.charts.get(id);
	return diffDocuments(document, withShape(document, text));
}

async function readError(response: Response): Promise<{ status: number; code: string }> {
	const { error } = ErrorResponseSchema.parse(await response.json());
	return { status: response.status, code: error.code };
}

describe('charts', () => {
	it('goes from new to edited, listed, renamed, copied and binned', async () => {
		const id = await createChart({ title: ' Checkout ' });
		const applied = await api.asOwner(`/api/charts/${id}/operations`, {
			method: 'POST',
			body: { batchId: 'one', operations: addShapeTo(id, 'API') },
		});
		expect(await applied.json()).toEqual({ revision: 1 });

		const chart = ChartSchema.parse(await (await api.asOwner(`/api/charts/${id}`)).json());
		expect(chart).toMatchObject({ title: 'Checkout', folder: null, revision: 1, nodeCount: 1 });
		expect(shapeTexts(chart.document)).toEqual(['API']);

		const renamed = await api.asOwner(`/api/charts/${id}`, {
			method: 'PATCH',
			body: { folder: 'Work' },
		});
		expect(ChartSummarySchema.parse(await renamed.json())).toMatchObject({
			title: 'Checkout',
			folder: 'Work',
		});
		const copied = await api.asOwner(`/api/charts/${id}/duplicate`, { method: 'POST' });
		expect(ChartSummarySchema.parse(await copied.json()).title).toBe('Checkout copy');

		expect((await api.asOwner(`/api/charts/${id}`, { method: 'DELETE' })).status).toBe(204);
		const list = async (query: string): Promise<string[]> => {
			const response = await api.asOwner(`/api/charts${query}`);
			return ChartListResponseSchema.parse(await response.json()).charts.map(({ title }) => title);
		};
		expect(await list('')).toEqual(['Checkout copy']);
		expect(await list('?bin=true')).toEqual(['Checkout']);
		await api.asOwner(`/api/charts/${id}/restore`, { method: 'POST' });
		expect(await list('?bin=true')).toEqual([]);

		const tooSoon = await api.asOwner(`/api/charts/${id}/forever`, { method: 'DELETE' });
		expect(await readError(tooSoon)).toEqual({ status: 409, code: 'CHART_NOT_IN_BIN' });
	});

	it('saves, shows and restores versions', async () => {
		const id = await createChart({ document: withShape(createLargeDocument(1), 'kept') });
		const saved = await api.asOwner(`/api/charts/${id}/versions`, {
			method: 'POST',
			body: { name: 'Good' },
		});
		const version = VersionSchema.parse(await saved.json());
		api.charts.edit(id, Owner, (document) => withShape(document, 'mistake'));

		const path = `/api/charts/${id}/versions`;
		const detail = VersionDetailSchema.parse(
			await (await api.asOwner(`${path}/${version.id}`)).json(),
		);
		expect(shapeTexts(detail.document)).toEqual(['Service 0', 'kept']);
		expect((await api.asOwner(`${path}/${version.id}/restore`, { method: 'POST' })).status).toBe(
			200,
		);
		expect(shapeTexts(api.charts.get(id).document)).toEqual(['Service 0', 'kept']);
		const list = VersionListResponseSchema.parse(await (await api.asOwner(path)).json());
		expect(list.versions.map(({ reason }) => reason)).toEqual(['before-restore', 'manual']);
	});
});

describe('requests that make no sense', () => {
	it.each<[string, object, number, string]>([
		['an empty title', { body: { title: ' ' } }, 400, 'INVALID_REQUEST'],
		['a list for a body', { body: [] }, 400, 'INVALID_REQUEST'],
		[
			'broken JSON',
			{ raw: '{"title":', headers: { 'content-type': 'application/json' } },
			400,
			'INVALID_REQUEST',
		],
		[
			'a form',
			{ raw: 'title=x', headers: { 'content-type': 'application/x-www-form-urlencoded' } },
			400,
			'INVALID_REQUEST',
		],
		[
			'another website',
			{ body: {}, headers: { origin: 'https://evil.example' } },
			403,
			'WRONG_ORIGIN',
		],
	])('refuses %s', async (_name, request, status, code) => {
		const { body, raw, headers } = request as {
			body?: unknown;
			raw?: string;
			headers?: Record<string, string>;
		};
		const { secret } = api.access.sessions.start('Test');
		const response = await api.app.request('/api/charts', {
			method: 'POST',
			headers: {
				origin: TestPublicUrl,
				cookie: `chart_session=${secret}`,
				'content-type': 'application/json',
				...headers,
			},
			body: raw ?? JSON.stringify(body),
		});
		expect(await readError(response)).toEqual({ status, code });
		expect(api.charts.list()).toEqual([]);
	});

	it('takes a 3 MB chart and a 3 MB edit, but not a 13 MB edit or a 100 KB title', async () => {
		const notes = 'x'.repeat(20_000);
		const page = firstPage(createLargeDocument(0));
		for (let index = 0; index < 160; index += 1) {
			const node = createNode({ shape: 'general.rectangle', notes });
			page.nodes[node.id] = node;
		}
		const id = await createChart({ document: { version: 1, pages: [page] } });
		const operations = Object.values(page.nodes).map((node) => ({
			type: 'putNode',
			pageId: page.id,
			node,
		}));
		const send = (batchId: string, times: number): Promise<Response> =>
			api.asOwner(`/api/charts/${id}/operations`, {
				method: 'POST',
				body: { batchId, operations: Array(times).fill(operations).flat() },
			});
		expect((await send('large', 1)).status).toBe(200);
		expect(await readError(await send('huge', 4))).toEqual({
			status: 413,
			code: 'REQUEST_TOO_LARGE',
		});
		const rename = await api.asOwner(`/api/charts/${id}`, {
			method: 'PATCH',
			body: { title: 'x'.repeat(100_000) },
		});
		expect((await readError(rename)).status).toBe(413);
	});

	it('keeps an unexpected failure to itself, and logs it under the id it answers with', async () => {
		const lines: string[] = [];
		const logger = pino({ level: 'error' }, { write: (line: string) => void lines.push(line) });
		const broken = createTestApi({ logger });
		vi.spyOn(broken.charts, 'list').mockImplementation(() => {
			throw new Error('SQLITE_CORRUPT at /srv/secret');
		});
		const response = await broken.asOwner('/api/charts');
		expect(response.status).toBe(500);
		expect(await response.text()).not.toContain('SQLITE');
		expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
			requestId: response.headers.get('x-request-id'),
			err: { message: 'SQLITE_CORRUPT at /srv/secret' },
		});
		broken.connection.close();
	});
});

describe('live events', () => {
	it('starts with the revision, then sends each change as it is saved', async () => {
		const id = await createChart();
		const response = await api.asOwner(`/api/charts/${id}/events`);
		expect(response.headers.get('content-type')).toBe('text/event-stream');
		expect(response.headers.get('x-accel-buffering')).toBe('no');
		expect(response.headers.get('cache-control')).toBe('no-store, no-transform');
		const reader = (response.body as ReadableStream<Uint8Array>).getReader();
		const next = async (): Promise<unknown> => {
			const { value } = await reader.read();
			return JSON.parse(new TextDecoder().decode(value).replace(/^data: /, ''));
		};
		expect(await next()).toEqual({ type: 'ready', revision: 0 });
		const operations = addShapeTo(id, 'live');
		await api.asOwner(`/api/charts/${id}/operations`, {
			method: 'POST',
			body: { batchId: 'mine', operations },
		});
		expect(await next()).toEqual({
			type: 'operations',
			revision: 1,
			batchId: 'mine',
			actor: Owner,
			operations,
		});
		expect(api.charts.countSubscribers(id)).toBe(1);
		await reader.cancel();
		await vi.waitFor(() => expect(api.charts.countSubscribers(id)).toBe(0));
	});

	it('ends once the session has', async () => {
		const quick = createTestApi({ heartbeatInMs: 5 });
		const { id } = quick.charts.create({ title: 'x', folder: null }, Owner);
		const response = await quick.asOwner(`/api/charts/${id}/events`);
		quick.access.sessions.end(quick.sessionId);
		expect(await response.text()).toContain('"ready"');
		expect(quick.charts.countSubscribers(id)).toBe(0);
		quick.connection.close();
	});

	it('answers 404 rather than opening a stream for a chart that is gone', async () => {
		expect((await api.asOwner('/api/charts/nothing/events')).status).toBe(404);
	});

	it('leaves nobody listening after a HEAD request', async () => {
		const id = await createChart();
		expect((await api.asOwner(`/api/charts/${id}/events`, { method: 'HEAD' })).status).toBe(200);
		expect(api.charts.countSubscribers(id)).toBe(0);
	});
});

describe('sharing', () => {
	it('opens one chart to anyone with the link, until it is stopped', async () => {
		const id = await createChart({ title: 'Public', document: createLargeDocument(2) });
		const { token } = ShareResponseSchema.parse(
			await (await api.asOwner(`/api/charts/${id}/share`, { method: 'POST' })).json(),
		);
		const shared = await api.asStranger(`/api/shared/${token}`);
		expect(SharedChartSchema.parse(await shared.json()).title).toBe('Public');
		expect(shared.headers.get('cache-control')).toBe('no-store');
		const picture = `/api/shared/${token}/export?format=svg`;
		expect((await api.asStranger(picture)).status).toBe(200);
		expect((await api.asStranger(`/api/charts/${id}`)).status).toBe(401);

		await api.asOwner(`/api/charts/${id}/share`, { method: 'DELETE' });
		for (const path of [`/api/shared/${token}`, picture]) {
			expect(await readError(await api.asStranger(path))).toEqual({
				status: 404,
				code: 'LINK_NOT_FOUND',
			});
		}
	});
});

describe('many pictures at once', () => {
	const limits = { drawingLimit: 3, memoryLimitInBytes: 1_000 };

	it('turns away a visitor who wants too many, while the owner is served as usual', async () => {
		const stuck = vi.fn(() => new Promise<never>(() => undefined));
		const busy = createTestApi({
			pictures: {
				owner: new PictureService({ ...limits, draw: async () => new Uint8Array(4) }),
				shared: new PictureService({ ...limits, draw: stuck }),
				close: async () => undefined,
			},
		});
		const { id } = busy.charts.create({ title: 'x', folder: null }, Owner);
		const { token } = busy.charts.share(id);
		const ask = (scale: number) =>
			busy.asStranger(`/api/shared/${token}/export?format=png&scale=${scale}`);
		void ask(1);
		void ask(2);
		await vi.waitFor(() => expect(stuck).toHaveBeenCalledOnce());
		const refused = await ask(3);
		expect(refused.headers.get('retry-after')).toBe('5');
		expect(await readError(refused)).toEqual({ status: 503, code: 'TOO_MANY_PICTURES' });
		expect((await busy.asOwner(`/api/charts/${id}/thumbnail`)).status).toBe(200);
		expect((await busy.asStranger('/api/health')).status).toBe(200);
		busy.connection.close();
	});
});

describe('the address for agents', () => {
	const endless = () => {
		let sent = 0;
		const body = new ReadableStream({
			pull(controller) {
				sent += 1;
				controller.enqueue(new Uint8Array(1024 * 1024));
			},
		});
		return { body, countSent: () => sent };
	};
	const post = (from: TestApi, body: ReadableStream) =>
		from.app.request('/mcp', {
			method: 'POST',
			headers: { origin: TestPublicUrl },
			body,
			duplex: 'half',
		} as RequestInit);

	it('turns away a stranger without reading what they send', async () => {
		const fetch = vi.fn();
		const answer = new Response('No token', {
			status: 401,
			headers: { 'WWW-Authenticate': 'Bearer resource_metadata="x"' },
		});
		const guarded = createTestApi({ mcp: { refuse: async () => answer, fetch } });
		const { body, countSent } = endless();
		const response = await post(guarded, body);
		expect(response.status).toBe(401);
		expect(response.headers.get('www-authenticate')).toBe('Bearer resource_metadata="x"');
		expect(await response.text()).toBe('No token');
		// A stream fetches one piece before anybody asks.
		expect(countSent()).toBeLessThanOrEqual(1);
		expect(fetch).not.toHaveBeenCalled();
		guarded.connection.close();
	});

	it('still limits what a known agent sends', async () => {
		const open = createTestApi({
			mcp: {
				refuse: async () => null,
				fetch: async (request) => new Response(await request.arrayBuffer()),
			},
		});
		const { body, countSent } = endless();
		expect((await post(open, body)).status).toBe(413);
		expect(countSent()).toBeLessThan(10);
		open.connection.close();
	});
});

describe('files', () => {
	it('exports every format under the name of the chart', async () => {
		const id = await createChart({ title: 'Café', document: createLargeDocument(3) });
		const exported = async (query: string): Promise<Response> => {
			const response = await api.asOwner(`/api/charts/${id}/export?${query}`);
			expect(response.status).toBe(200);
			return response;
		};
		const png = await exported('format=png&scale=1');
		expect(png.headers.get('content-type')).toBe('image/png');
		expect(png.headers.get('content-disposition')).toBe(
			`attachment; filename="Cafe.png"; filename*=UTF-8''Caf%C3%A9.png`,
		);
		expect(
			Buffer.from(await png.arrayBuffer())
				.subarray(1, 4)
				.toString(),
		).toBe('PNG');
		expect(await (await exported('format=mermaid')).text()).toContain('Service 1');
		const json = await exported('format=json');
		expect(await json.json()).toEqual(api.charts.get(id).document);
	});

	it('sends an SVG that can do nothing if it is opened from our own address', async () => {
		const id = await createChart({ document: createLargeDocument(1) });
		const response = await api.asOwner(`/api/charts/${id}/export?format=svg`);
		const policy = response.headers.get('content-security-policy');
		expect(policy).toMatch(/^sandbox; default-src 'none'/);
		expect(policy).not.toContain("'self'");
		expect(response.headers.get('content-disposition')).toMatch(/^attachment/);
	});

	it('refuses a page that is not there, or a picture of a silly size', async () => {
		const id = await createChart();
		const missing = await api.asOwner(`/api/charts/${id}/export?format=svg&page=nothing`);
		expect(await readError(missing)).toEqual({ status: 404, code: 'PAGE_NOT_FOUND' });
		for (const scale of ['100', '1.5', '0', 'big']) {
			const response = await api.asOwner(`/api/charts/${id}/export?format=png&scale=${scale}`);
			expect((await readError(response)).status, scale).toBe(400);
		}
	});

	it('sends a small thumbnail that is kept until the chart changes', async () => {
		const id = await createChart({ document: createLargeDocument(200) });
		const path = `/api/charts/${id}/thumbnail?theme=dark`;
		const current = await api.asOwner(`${path}&v=0`);
		expect(current.headers.get('content-type')).toBe('image/png');
		expect(current.headers.get('cache-control')).toContain('immutable');
		const png = Buffer.from(await current.arrayBuffer());
		expect(png.readUInt32BE(16)).toBeLessThanOrEqual(640);
		expect(png.readUInt32BE(16)).toBeGreaterThan(300);
		expect((await api.asOwner(`${path}&v=9`)).headers.get('cache-control')).toBe('no-store');
	});

	it('draws a thumbnail for a chart with nothing on it', async () => {
		const id = await createChart();
		expect((await api.asOwner(`/api/charts/${id}/thumbnail`)).status).toBe(200);
	});
});

describe('import and layout', () => {
	const importChart = async (body: object): Promise<Response> =>
		api.asOwner('/api/import', { method: 'POST', body });

	it('arranges a Mermaid diagram, which has no positions of its own', async () => {
		const response = await importChart({
			format: 'mermaid',
			content: 'flowchart LR\n  a[Web] --> b[API] --> c[(Database)]',
		});
		const { chart } = ImportResponseSchema.parse(await response.json());
		expect(chart).toMatchObject({ title: 'Imported chart', nodeCount: 3, edgeCount: 2 });
		const { nodes } = firstPage(api.charts.get(chart.id).document);
		const across = ['Web', 'API', 'Database'].map(
			(text) => Object.values(nodes).find((node) => node.text === text)?.x ?? Number.NaN,
		);
		expect(across).toEqual(across.toSorted((a, b) => a - b));
		expect(new Set(across).size).toBe(3);
	});

	it('takes back the JSON it exports', async () => {
		const document = createLargeDocument(3);
		const response = await importChart({
			format: 'json',
			content: JSON.stringify(document),
			title: 'Back again',
		});
		const { chart } = ImportResponseSchema.parse(await response.json());
		expect(api.charts.get(chart.id).document).toEqual(document);
	});

	it.each([
		['json', 'not json'],
		['json', '{"pages":[]}'],
		['drawio', 'not xml'],
		['mermaid', 'pie title Pets\n "Dogs" : 386'],
	])('explains a %s file it cannot read', async (format, content) => {
		const response = await importChart({ format, content });
		expect((await readError(response)).status).toBe(400);
		expect(api.charts.list()).toEqual([]);
	});

	it('arranges a page without saving anything', async () => {
		const page = firstPage(createLargeDocument(3));
		for (const node of Object.values(page.nodes)) page.nodes[node.id] = { ...node, x: 0, y: 0 };
		const response = await api.asOwner('/api/layout', {
			method: 'POST',
			body: { page, direction: 'down' },
		});
		const laidOut = LayoutResponseSchema.parse(await response.json()).page;
		expect(new Set(Object.values(laidOut.nodes).map(({ y }) => y)).size).toBe(3);
		expect(api.charts.list()).toEqual([]);
	});
});

describe('pages and assets in production', () => {
	let folder: string;
	let site: TestApi;

	beforeEach(() => {
		folder = mkdtempSync(join(tmpdir(), 'chart-assets-test-'));
		mkdirSync(join(folder, 'assets'));
		mkdirSync(join(folder, 'aws'));
		writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Chart</title>');
		writeFileSync(join(folder, 'favicon.svg'), '<svg/>');
		writeFileSync(join(folder, 'assets', 'app-abc.js'), 'run()');
		writeFileSync(join(folder, 'aws', 'lambda.svg'), '<svg/>');
		site = createTestApi({
			config: { publicUrl: TestPublicUrl, isProduction: true },
			assets: { webDir: folder, iconsDir: folder, fontsDir: folder },
		});
	});

	afterEach(() => {
		site.connection.close();
		rmSync(folder, { recursive: true });
	});

	it.each(['/', '/index.html', '/charts/abc', '/connect/abc', '/shared/a-token_1'])(
		'sends the app for %s, checked again every time',
		async (path) => {
			const response = await site.asStranger(path);
			expect(await response.text()).toContain('<title>Chart</title>');
			expect(response.headers.get('cache-control')).toBe('no-cache');
			expect(response.headers.get('content-security-policy')).toBe(
				"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
			);
			expect(response.headers.get('x-content-type-options')).toBe('nosniff');
			expect(response.headers.get('referrer-policy')).toBe('same-origin');
			expect(response.headers.get('x-robots-tag')).toBe('noindex');
		},
	);

	it.each([
		'/assets/old-abc.js',
		'/icons/aws/nothing.svg',
		'/fonts/nothing.woff2',
		'/robots.txt',
		'/oauth/nothing',
		'/.well-known/nothing',
		'/mcp',
		'/assets/..%2f..%2fetc/passwd',
	])('answers 404 for %s, not the app', async (path) => {
		const response = await site.asStranger(path);
		expect(await response.text()).not.toContain('<title>');
		expect(response.status).toBe(404);
	});

	it('lets a browser keep built files for good, and icons for a day', async () => {
		const script = await site.asStranger('/assets/app-abc.js');
		expect(script.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
		const icon = await site.asStranger('/icons/aws/lambda.svg');
		expect(icon.headers.get('content-type')).toMatch(/^image\/svg\+xml/);
		expect(icon.headers.get('cache-control')).toBe('public, max-age=86400');
		const again = await site.asStranger('/icons/aws/lambda.svg', {
			headers: { 'if-none-match': icon.headers.get('etag') ?? '' },
		});
		expect(again.status).toBe(304);
	});
});
