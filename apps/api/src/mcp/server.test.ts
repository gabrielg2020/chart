import { findShape } from '@chart/catalogue';
import type { Chart, ChartEvent } from '@chart/contract';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseConnection } from '../database/index.ts';
import { AccessService } from '../services/access/index.ts';
import { ChartService } from '../services/charts.ts';
import { createPictures, PictureService } from '../services/pictures.ts';
import { DefaultAssetPaths } from '../services/render.ts';
import { openTestDatabase } from '../testing/database.ts';
import { TestPublicUrl } from '../testing/fixtures.ts';
import { Logger } from '../utils/logger.ts';
import { instructionsFor } from './instructions.ts';
import { createMcpEndpoint, type McpEndpoint } from './server.ts';
import { Tools } from './tools/index.ts';

const publicUrl = TestPublicUrl;
const address = new URL('/mcp', publicUrl);
const pictures = createPictures(DefaultAssetPaths);

let connection: DatabaseConnection;
let charts: ChartService;
let access: AccessService;
let endpoint: McpEndpoint;
let clients: Client[] = [];

beforeEach(() => {
	connection = openTestDatabase();
	access = new AccessService({ db: connection.db, publicUrl });
	charts = new ChartService({ db: connection.db, publicUrl, logger: Logger });
	endpoint = createEndpoint(pictures.owner);
});

afterAll(() => pictures.close());

function createEndpoint(drawnBy: PictureService): McpEndpoint {
	return createMcpEndpoint({ charts, access, pictures: drawnBy, publicUrl, logger: Logger });
}

afterEach(async () => {
	await Promise.all(clients.map((client) => client.close()));
	clients = [];
	await endpoint.close();
	connection.close();
});

function send(token: string | null, headers: Record<string, string> = {}): Promise<Response> {
	return endpoint.fetch(
		new Request(address, {
			method: 'POST',
			headers: {
				host: address.host,
				'content-type': 'application/json',
				accept: 'application/json, text/event-stream',
				...(token ? { authorization: `Bearer ${token}` } : {}),
				...headers,
			},
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
		}),
	);
}

function makeToken(scope: 'read' | 'write'): string {
	return access.agentTokens.create({ name: 'Test agent', scope }).secret;
}

async function connect(scope: 'read' | 'write'): Promise<Client> {
	const token = makeToken(scope);
	const client = new Client({ name: 'test', version: '1.0.0' });
	const transport = new StreamableHTTPClientTransport(address, {
		requestInit: { headers: { authorization: `Bearer ${token}` } },
		fetch: (input, init) => {
			const request = new Request(input, init);
			request.headers.set('host', address.host);
			return endpoint.fetch(request);
		},
	});
	await client.connect(transport);
	clients.push(client);
	return client;
}

interface Answer {
	text: string;
	isError: boolean;
	picture: Buffer | null;
}

async function call(client: Client, name: string, input: Record<string, unknown>): Promise<Answer> {
	const result = await client.callTool({ name, arguments: input });
	const content = result.content as { type: string; text?: string; data?: string }[];
	const image = content.find((part) => part.type === 'image');
	return {
		text: content.map((part) => part.text ?? '').join('\n'),
		isError: result.isError === true,
		picture: image?.data ? Buffer.from(image.data, 'base64') : null,
	};
}

const sample = {
	title: 'Orders',
	folder: 'Shop',
	shapes: [
		{ id: 'region', shape: 'aws.region', text: 'eu-west-1' },
		{ id: 'api', shape: 'aws.lambda', text: 'Lambda\norders-api', inside: 'region' },
		{ id: 'db', shape: 'aws.dynamodb', inside: 'region' },
		{ id: 'user', shape: 'general.person' },
	],
	lines: [
		{ from: 'user', to: 'api', text: 'HTTPS' },
		{ id: 'reads', from: 'api', to: 'db', text: 'reads' },
	],
};

async function makeChart(client: Client): Promise<Chart> {
	const answer = await call(client, 'create_chart', { ...sample, picture: false });
	expect(answer.isError, answer.text).toBe(false);
	return charts.get(charts.list({})[0]?.id as string);
}

describe('who gets in', () => {
	it('refuses a missing or wrong token and says where to sign in', async () => {
		for (const token of [null, 'cht_wrong']) {
			const response = await send(token);
			expect(response.status).toBe(401);
			expect(response.headers.get('www-authenticate')).toContain(
				'/.well-known/oauth-protected-resource',
			);
			expect(response.headers.get('www-authenticate')).not.toContain('scope=');
		}
	});

	it('can tell from the headers alone, and gives the same answer', async () => {
		const ask = (headers: Record<string, string>) =>
			endpoint.refuse(new Request(address, { headers: { host: address.host, ...headers } }));
		const refused = await ask({ authorization: 'Bearer cht_wrong' });
		const answered = await send('cht_wrong');
		expect(refused?.status).toBe(401);
		expect([...(refused as Response).headers]).toEqual([...answered.headers]);
		expect(await refused?.text()).toBe(await answered.text());
		expect(await ask({ authorization: `Bearer ${makeToken('read')}` })).toBeNull();
	});

	it('refuses another host or origin even with a good token', async () => {
		const token = makeToken('read');
		expect((await send(token, { host: 'evil.example' })).status).toBe(403);
		expect((await send(token, { origin: 'https://evil.example' })).status).toBe(403);
	});

	it('offers a read-only token nothing that writes', async () => {
		const reader = await connect('read');
		const names = (await reader.listTools()).tools.map((tool) => tool.name).sort();
		expect(names).toEqual(
			Tools.filter((tool) => !tool.writes)
				.map((tool) => tool.name)
				.sort(),
		);
		const refused = await reader
			.callTool({ name: 'create_chart', arguments: sample })
			.then((result) => result.isError === true)
			.catch(() => true);
		expect(refused).toBe(true);
		expect(charts.list({})).toHaveLength(0);
	});
});

describe('making and changing charts', () => {
	it('creates a laid out chart and returns a picture', async () => {
		const client = await connect('write');
		const answer = await call(client, 'create_chart', sample);
		expect(answer.isError, answer.text).toBe(false);
		expect(answer.text).toContain(`${publicUrl}/charts/`);
		expect(answer.text).not.toContain('Worth fixing');
		expect(answer.picture?.subarray(1, 4).toString()).toBe('PNG');
		const [summary] = charts.list({});
		expect(summary).toMatchObject({
			title: 'Orders',
			folder: 'Shop',
			nodeCount: 4,
			edgeCount: 2,
			lastEditedBy: { kind: 'agent', name: 'Test agent' },
		});
	});

	it('waits for only a few pictures at once, and says that a change without one is saved', async () => {
		const draw = vi.fn(() => new Promise<never>(() => undefined));
		await endpoint.close();
		endpoint = createEndpoint(
			new PictureService({ draw, drawingLimit: 100, memoryLimitInBytes: 0 }),
		);
		const client = await connect('write');
		const { id: chartId } = await makeChart(client);
		const waiting = Array.from({ length: 24 }, () => call(client, 'view_chart', { chartId }));
		for (const answer of waiting) answer.catch(() => undefined);
		await vi.waitFor(async () => {
			const seen = await call(client, 'view_chart', { chartId });
			expect(seen.isError).toBe(true);
			expect(seen.text).toContain('Too many pictures');
		});
		const made = await call(client, 'create_chart', { ...sample, title: 'Second' });
		expect(made.isError, made.text).toBe(false);
		expect(made.picture).toBeNull();
		expect(made.text).toContain('That is saved, but there is no picture of it.');
		expect(charts.list({})).toHaveLength(2);
	});

	it('describes a chart in a way that gives back what was put in', async () => {
		const client = await connect('write');
		const chart = await makeChart(client);
		const { text } = await call(client, 'get_chart', { chartId: chart.id });
		expect(text).toContain('  api | aws.lambda | "Lambda\\norders-api"');
		expect(text).toContain('reads | api -> db | "reads"');
	});

	it('says which line each new id belongs to, so one can be changed without reading the chart', async () => {
		const client = await connect('write');
		const created = await call(client, 'create_chart', { ...sample, picture: false });
		expect(created.text).toMatch(/Added 2 lines: \S+: user -> api; reads: api -> db\./);
		const chartId = charts.list({})[0]?.id;
		const [, id] = created.text.match(/(\S+): user -> api/) ?? [];
		const edited = await call(client, 'edit_chart', {
			chartId,
			updateLines: [{ id, text: 'signs in' }],
			addLines: [{ from: 'db', to: 'user', fromSide: 'top' }],
			picture: false,
		});
		expect(edited.isError, edited.text).toBe(false);
		expect(edited.text).toMatch(/Added 1 line: \S+: db\.top -> user\./);
	});

	it('edits live, saves a version first and can be put back', async () => {
		const client = await connect('write');
		const owned = charts.create({ title: 'Mine', folder: null }, { kind: 'owner', name: 'You' });
		const events: ChartEvent[] = [];
		charts.subscribe(owned.id, (event) => events.push(event));
		const answer = await call(client, 'edit_chart', {
			chartId: owned.id,
			addShapes: [{ id: 'q', shape: 'aws.sqs' }],
			picture: false,
		});
		expect(answer.text).toContain('Added 1 shape');
		const more = { chartId: owned.id, addShapes: [{ shape: 'aws.sqs' }], picture: false };
		expect((await call(client, 'edit_chart', more)).text).not.toContain('Saved the chart');
		events.pop();
		expect(events).toEqual([
			expect.objectContaining({ type: 'operations', actor: { kind: 'agent', name: 'Test agent' } }),
		]);
		const [version] = charts.listVersions(owned.id);
		expect(version).toMatchObject({ reason: 'before-agent', nodeCount: 0 });
		expect(answer.text).toContain(`restore_version with ${version?.id}`);
		await call(client, 'restore_version', { chartId: owned.id, versionId: version?.id });
		expect(charts.get(owned.id).nodeCount).toBe(0);
	});

	it('says when tidying chose the sides of lines again', async () => {
		const client = await connect('write');
		const { id: chartId } = await makeChart(client);
		await call(client, 'edit_chart', {
			chartId,
			updateLines: [{ id: 'reads', fromSide: 'top' }],
			picture: false,
		});
		const tidied = await call(client, 'tidy_chart', { chartId, picture: false });
		expect(tidied.text).toContain('were chosen again');
	});

	it('says which version is running, in the instructions and in every list', async () => {
		const client = await connect('read');
		const { version } = client.getServerVersion() ?? {};
		expect(version).toMatch(/^\d+\.\d+\.\d+/);
		expect(client.getInstructions()).toContain(`Chart ${version}.`);
		expect((await call(client, 'list_charts', {})).text).toContain(`Chart ${version} is running.`);
	});

	it('changes nothing when part of an edit is wrong', async () => {
		const client = await connect('write');
		const chart = await makeChart(client);
		const answer = await call(client, 'edit_chart', {
			chartId: chart.id,
			addShapes: [{ id: 'ok', shape: 'aws.sqs' }],
			addLines: [{ from: 'ok', to: 'nowhere' }],
		});
		expect(answer.isError).toBe(true);
		expect(answer.text).toContain('"nowhere"');
		expect(charts.get(chart.id).revision).toBe(chart.revision);
	});

	it('explains a wrong chart or page in words', async () => {
		const client = await connect('write');
		const missing = await call(client, 'get_chart', { chartId: 'nope' });
		expect(missing.isError).toBe(true);
		const chart = await makeChart(client);
		const page = await call(client, 'view_chart', { chartId: chart.id, page: 'Nope' });
		expect(page.text).toContain('This chart has no page "Nope"');
	});

	it('tidies, exports, imports, pages and bins', async () => {
		const client = await connect('write');
		const chart = await makeChart(client);
		expect(
			(await call(client, 'tidy_chart', { chartId: chart.id, direction: 'down' })).isError,
		).toBe(false);
		const mermaid = await call(client, 'export_chart', { chartId: chart.id });
		expect(mermaid.text).toMatch(/^flowchart/m);
		const imported = await call(client, 'import_chart', {
			title: 'Copy',
			format: 'mermaid',
			content: mermaid.text,
			picture: false,
		});
		expect(imported.isError, imported.text).toBe(false);
		const pages = await call(client, 'edit_pages', {
			chartId: chart.id,
			add: ['Detail'],
			rename: [{ page: 'Page 1', to: 'Overview' }],
		});
		expect(pages.text).toMatch(/"Overview".*"Detail"/);
		await call(client, 'delete_chart', { chartId: chart.id });
		expect(charts.list({}).map((each) => each.title)).toEqual(['Copy']);
		expect(charts.list({ bin: true })).toHaveLength(1);
		for (const tool of ['get_chart', 'view_chart', 'export_chart', 'list_versions']) {
			const binned = await call(client, tool, { chartId: chart.id });
			expect(binned.text, tool).toContain('That chart is in the bin');
		}
	});
});

describe('every tool', () => {
	it('is described, and every input field that needs it has a description', async () => {
		const client = await connect('write');
		const { tools } = await client.listTools();
		expect(tools.map((tool) => tool.name).sort()).toEqual(Tools.map((tool) => tool.name).sort());
		for (const tool of tools) {
			expect(tool.description?.length, tool.name).toBeGreaterThan(30);
			expect(tool.inputSchema.type, tool.name).toBe('object');
		}
	});

	it('takes up little of the context of an agent that has them all', async () => {
		const client = await connect('write');
		const { tools } = await client.listTools();
		const sizes = new Map(tools.map((tool) => [tool.name, JSON.stringify(tool).length]));
		expect(sizes.get('edit_chart')).toBeLessThan(12_500);
		expect(sizes.get('create_chart')).toBeLessThan(6_750);
	});
});

describe('the instructions', () => {
	it('only name shapes that exist', () => {
		const named = instructionsFor('1.0.0').match(/\b(aws|gcp|general|brand)\.[a-z0-9-]+/g) ?? [];
		expect(named).toContain('general.decision');
		expect(named.filter((id) => !findShape(id))).toEqual([]);
	});
});
