import type { Connection, ConnectionRequest } from '@chart/contract';
import { describe, expect, it, vi } from 'vitest';
import {
	OauthClientsTable,
	OauthCodesTable,
	OauthGrantsTable,
	OauthRequestsTable,
	OauthTokensTable,
} from '../database/schema.ts';
import type { TokenResponse } from '../services/access/oauth.ts';
import {
	type AccessHarness,
	CodeChallenge,
	CodeVerifier,
	createAccessHarness,
	Day,
	type HarnessOptions,
	Hour,
	Minute,
	Second,
} from '../testing/access.ts';

const claudeId = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
const claudeCallback = 'https://claude.ai/api/mcp/auth_callback';
const claudeCodeId = 'https://claude.ai/oauth/claude-code-client-metadata';
const resource = 'https://chart.test/mcp';

/** What claude.ai really publishes at these addresses. */
const descriptions: Record<string, object> = {
	[claudeId]: {
		client_id: claudeId,
		client_name: 'Claude',
		redirect_uris: [claudeCallback],
		token_endpoint_auth_method: 'none',
	},
	[claudeCodeId]: {
		client_id: claudeCodeId,
		client_name: 'Claude Code',
		redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
		token_endpoint_auth_method: 'none',
	},
};

function answerWith(documents: Record<string, unknown>) {
	return vi.fn<typeof fetch>(async (address) => {
		const document = documents[String(address)];
		return document === undefined
			? new Response('Not found', { status: 404 })
			: new Response(typeof document === 'string' ? document : JSON.stringify(document));
	});
}

async function start(options: HarnessOptions = {}) {
	const harness = await createAccessHarness({ fetch: answerWith(descriptions), ...options });
	return { ...harness, cookie: await harness.signIn() };
}

type Started = AccessHarness & { cookie: string };

function authorise(
	{ call }: AccessHarness,
	changes: Record<string, string | undefined> = {},
	extra = '',
): Promise<Response> {
	const query = new URLSearchParams();
	const fields = {
		response_type: 'code',
		client_id: claudeId,
		redirect_uri: claudeCallback,
		code_challenge: CodeChallenge,
		code_challenge_method: 'S256',
		scope: 'read write',
		state: 'opaque state',
		resource,
		...changes,
	};
	for (const [name, value] of Object.entries(fields)) {
		if (value !== undefined) query.set(name, value);
	}
	return call(`/oauth/authorize?${query}${extra}`);
}

function readRequestId(response: Response): string {
	const location = response.headers.get('location') ?? '';
	expect(response.status).toBe(302);
	expect(location).toMatch(/^https:\/\/chart\.test\/connect\/[A-Za-z0-9_-]{43}$/);
	return location.split('/').at(-1) ?? '';
}

async function answer(
	{ call, cookie }: Started,
	id: string,
	body: object = { decision: 'allow', scope: 'write' },
): Promise<URL> {
	const response = await call(`/api/oauth/requests/${id}`, { cookie, body });
	expect(response.status).toBe(200);
	return new URL(((await response.json()) as { redirectTo: string }).redirectTo);
}

async function getCode(
	harness: Started,
	changes: Record<string, string | undefined> = {},
	scope = 'write',
): Promise<string> {
	const id = readRequestId(await authorise(harness, changes));
	const redirect = await answer(harness, id, { decision: 'allow', scope });
	return redirect.searchParams.get('code') ?? '';
}

function swap(
	{ sendForm }: AccessHarness,
	code: string,
	changes: Record<string, string> = {},
): Promise<Response> {
	return sendForm('/oauth/token', {
		grant_type: 'authorization_code',
		client_id: claudeId,
		redirect_uri: claudeCallback,
		code_verifier: CodeVerifier,
		resource,
		code,
		...changes,
	});
}

async function connect(harness: Started, scope = 'write'): Promise<TokenResponse> {
	const response = await swap(harness, await getCode(harness, {}, scope));
	expect(response.status).toBe(200);
	return (await response.json()) as TokenResponse;
}

function refresh(
	{ sendForm }: AccessHarness,
	token: string,
	changes: Record<string, string> = {},
): Promise<Response> {
	return sendForm('/oauth/token', {
		grant_type: 'refresh_token',
		client_id: claudeId,
		refresh_token: token,
		...changes,
	});
}

async function refreshed(harness: AccessHarness, token: string): Promise<TokenResponse> {
	const response = await refresh(harness, token);
	expect(response.status).toBe(200);
	return (await response.json()) as TokenResponse;
}

async function expectError(response: Response, error: string, status = 400): Promise<void> {
	expect(((await response.json()) as { error: string }).error).toBe(error);
	expect(response.status).toBe(status);
	expect(response.headers.get('cache-control')).toBe('no-store');
}

async function listConnections({ call, cookie }: Started): Promise<Connection[]> {
	const response = await call('/api/connections', { cookie });
	return ((await response.json()) as { connections: Connection[] }).connections;
}

async function register(
	{ call }: AccessHarness,
	body: object,
	address?: string,
): Promise<Response> {
	return await call('/oauth/register', {
		body,
		headers: { origin: 'https://some.app' },
		...(address === undefined ? {} : { address }),
	});
}

async function registerApp(
	harness: AccessHarness,
	redirect = 'https://app.example/callback',
): Promise<string> {
	const response = await register(harness, { client_name: 'App', redirect_uris: [redirect] });
	expect(response.status).toBe(201);
	return ((await response.json()) as { client_id: string }).client_id;
}

describe('finding the way in', () => {
	it('describes the server and what it protects', async () => {
		const { call } = await createAccessHarness();
		const server = await call('/.well-known/oauth-authorization-server');
		expect(server.headers.get('access-control-allow-origin')).toBe('*');
		expect(await server.json()).toMatchObject({
			issuer: 'https://chart.test',
			authorization_endpoint: 'https://chart.test/oauth/authorize',
			token_endpoint: 'https://chart.test/oauth/token',
			registration_endpoint: 'https://chart.test/oauth/register',
			revocation_endpoint: 'https://chart.test/oauth/revoke',
			code_challenge_methods_supported: ['S256'],
			token_endpoint_auth_methods_supported: ['none'],
			client_id_metadata_document_supported: true,
			authorization_response_iss_parameter_supported: true,
			scopes_supported: ['read', 'write'],
		});
		for (const path of ['', '/mcp']) {
			const response = await call(`/.well-known/oauth-protected-resource${path}`);
			expect(await response.json()).toMatchObject({
				resource,
				authorization_servers: ['https://chart.test'],
			});
		}
	});

	it('lets apps in a browser use it from their own origin, without cookies', async () => {
		const { call } = await createAccessHarness();
		const response = await call('/oauth/token', {
			method: 'OPTIONS',
			headers: { origin: 'https://some.app', 'access-control-request-method': 'POST' },
		});
		expect(response.status).toBe(204);
		expect(response.headers.get('access-control-allow-origin')).toBe('*');
		expect(response.headers.get('access-control-allow-credentials')).toBeNull();
	});
});

describe('connecting an app', () => {
	it('goes from the request, through the owner, to a working token', async () => {
		const harness = await start();
		const id = readRequestId(await authorise(harness));
		const shown = await harness.call(`/api/oauth/requests/${id}`, { cookie: harness.cookie });
		expect(await shown.json()).toEqual({
			id,
			appName: 'Claude',
			returnsTo: 'claude.ai',
			requestedScope: 'write',
		} satisfies ConnectionRequest);

		const redirect = await answer(harness, id);
		expect(redirect.origin + redirect.pathname).toBe(claudeCallback);
		expect(redirect.searchParams.get('state')).toBe('opaque state');
		expect(redirect.searchParams.get('iss')).toBe('https://chart.test');

		const response = await swap(harness, redirect.searchParams.get('code') ?? '');
		expect(response.headers.get('cache-control')).toBe('no-store');
		const tokens = (await response.json()) as TokenResponse;
		expect(tokens).toMatchObject({
			token_type: 'Bearer',
			expires_in: 3600,
			scope: 'read write',
		});
		expect(harness.access.verifyBearer(tokens.access_token)).toMatchObject({
			actor: { kind: 'agent', name: 'Claude' },
			scope: 'write',
			clientId: claudeId,
		});
		expect(harness.access.verifyBearer(tokens.refresh_token)).toBeNull();
		expect(await listConnections(harness)).toMatchObject([{ appName: 'Claude', scope: 'write' }]);
	});

	it('stores no code or token that could be read back', async () => {
		const harness = await start();
		const code = await getCode(harness);
		const tokens = (await (await swap(harness, code)).json()) as TokenResponse;
		const stored = JSON.stringify([
			harness.db.select().from(OauthCodesTable).all(),
			harness.db.select().from(OauthTokensTable).all(),
		]);
		for (const secret of [code, tokens.access_token, tokens.refresh_token]) {
			expect(stored).not.toContain(secret.slice(4));
		}
	});

	it('gives only reading when the owner allows only that', async () => {
		const harness = await start();
		const tokens = await connect(harness, 'read');
		expect(tokens.scope).toBe('read');
		expect(harness.access.verifyBearer(tokens.access_token)?.scope).toBe('read');
		await expectError(
			await refresh(harness, tokens.refresh_token, { scope: 'read write' }),
			'invalid_scope',
		);
		expect((await refreshed(harness, tokens.refresh_token)).scope).toBe('read');
	});

	it('cannot be allowed more than the app asked for', async () => {
		const harness = await start();
		const id = readRequestId(await authorise(harness, { scope: 'read' }));
		const { cookie } = harness;
		const wider = { decision: 'allow', scope: 'write' };
		const response = await harness.call(`/api/oauth/requests/${id}`, { cookie, body: wider });
		expect(response.status).toBe(400);
		expect(harness.db.select().from(OauthCodesTable).all()).toEqual([]);
	});

	it('tells the app when the owner says no', async () => {
		const harness = await start();
		const id = readRequestId(await authorise(harness));
		const redirect = await answer(harness, id, { decision: 'deny' });
		expect(redirect.searchParams.get('error')).toBe('access_denied');
		expect(redirect.searchParams.get('state')).toBe('opaque state');
		expect(redirect.searchParams.get('iss')).toBe('https://chart.test');
		expect(redirect.searchParams.has('code')).toBe(false);
		const { cookie } = harness;
		expect((await harness.call(`/api/oauth/requests/${id}`, { cookie })).status).toBe(404);
	});

	it('can be answered once, within ten minutes', async () => {
		const harness = await start();
		const { cookie } = harness;
		const body = { decision: 'allow', scope: 'read' };
		const answered = readRequestId(await authorise(harness));
		await answer(harness, answered);
		const again = await harness.call(`/api/oauth/requests/${answered}`, { cookie, body });
		expect(again.status).toBe(404);

		const late = readRequestId(await authorise(harness));
		harness.advance(10 * Minute);
		expect((await harness.call(`/api/oauth/requests/${late}`, { cookie, body })).status).toBe(404);
	});

	it('cannot be answered from another website', async () => {
		const harness = await start();
		const id = readRequestId(await authorise(harness));
		const response = await harness.call(`/api/oauth/requests/${id}`, {
			cookie: harness.cookie,
			body: { decision: 'allow', scope: 'write' },
			headers: { origin: 'https://evil.com' },
		});
		expect(response.status).toBe(403);
	});
});

describe('where the browser is sent', () => {
	it.each([
		'https://claude.ai.evil.com/api/mcp/auth_callback',
		'https://claude.ai@evil.com/api/mcp/auth_callback',
		'https://evil.com/api/mcp/auth_callback',
		'https://claude.ai/api/mcp/auth_callback/../../../elsewhere',
		'https://claude.ai/api/mcp/auth_callback?next=https://evil.com',
		'https://claude.ai/api/mcp/auth_callback#fragment',
		'https://claude.ai/api/mcp/auth_callback/',
		'https://claude.ai:8443/api/mcp/auth_callback',
		'https://claude.ai\\@evil.com/api/mcp/auth_callback',
		'http://claude.ai/api/mcp/auth_callback',
		'//evil.com',
		'javascript:alert(1)',
		'',
	])('is never %s', async (redirect) => {
		const harness = await start();
		const response = await authorise(harness, { redirect_uri: redirect });
		expect(response.status).toBe(400);
		expect(response.headers.get('location')).toBeNull();
		expect(response.headers.get('content-type')).toContain('text/html');
		expect(await response.text()).not.toContain('evil.com');
	});

	it.each([
		['http://localhost:3118/callback', true],
		['http://127.0.0.1:50000/callback', true],
		['http://localhost/callback', true],
		['http://localhost.evil.com:3118/callback', false],
		['http://localhost:3118@evil.com/callback', false],
		['http://localhost:3118/elsewhere', false],
		['http://localhost:3118/callback?next=elsewhere', false],
		['https://localhost:3118/callback', false],
		['http://[::1]:3118/callback', false],
	])('may use any port on this computer: %s is %s', async (redirect, isAllowed) => {
		const harness = await start();
		const response = await authorise(harness, { client_id: claudeCodeId, redirect_uri: redirect });
		expect(response.status).toBe(isAllowed ? 302 : 400);
		if (!isAllowed) return;
		const { cookie } = harness;
		const shown = await harness.call(`/api/oauth/requests/${readRequestId(response)}`, { cookie });
		expect(await shown.json()).toMatchObject({ returnsTo: new URL(redirect).host });
	});

	it.each([
		['response_type', 'token', 'unsupported_response_type'],
		['code_challenge', undefined, 'invalid_request'],
		['code_challenge', 'short', 'invalid_request'],
		['code_challenge_method', 'plain', 'invalid_request'],
		['code_challenge_method', undefined, 'invalid_request'],
		['response_mode', 'fragment', 'invalid_request'],
		['scope', 'read admin', 'invalid_scope'],
		['resource', 'https://chart.test/other', 'invalid_target'],
		['resource', 'https://chart.test.evil.com/mcp', 'invalid_target'],
	])('is back to a trusted app when %s is %s', async (name, value, error) => {
		const harness = await start();
		const response = await authorise(harness, { [name]: value });
		const location = new URL(response.headers.get('location') ?? '');
		expect(response.status).toBe(302);
		expect(location.origin + location.pathname).toBe(claudeCallback);
		expect(location.searchParams.get('error')).toBe(error);
		expect(location.searchParams.get('state')).toBe('opaque state');
		expect(location.searchParams.get('iss')).toBe('https://chart.test');
		expect(harness.db.select().from(OauthRequestsTable).all()).toEqual([]);
	});

	it('is nowhere when a parameter is sent twice', async () => {
		const harness = await start();
		const twice = await authorise(harness, {}, '&redirect_uri=https://evil.com');
		expect(twice.status).toBe(400);
		expect(twice.headers.get('location')).toBeNull();
	});

	it('is not a site a stranger registered, until the owner has let that app in', async () => {
		const harness = await start();
		const clientId = await registerApp(harness, 'https://evil.com/landing');
		const app = { client_id: clientId, redirect_uri: 'https://evil.com/landing' };
		const bounced = await authorise(harness, { ...app, response_type: 'nonsense' });
		expect(bounced.status).toBe(400);
		expect(bounced.headers.get('location')).toBeNull();

		await swap(harness, await getCode(harness, app), app);
		const known = await authorise(harness, { ...app, response_type: 'nonsense' });
		expect(known.headers.get('location')).toMatch(/^https:\/\/evil\.com\/landing\?error=/);
	});

	it('carries the state back without letting it break out', async () => {
		const harness = await start();
		const state = 'a&code=stolen\r\nSet-Cookie: x=1#"><script>';
		const redirect = await answer(harness, readRequestId(await authorise(harness, { state })));
		expect(redirect.searchParams.get('state')).toBe(state);
		expect(redirect.searchParams.getAll('code')).toHaveLength(1);
		expect(redirect.href).not.toMatch(/[\r\n<>"]/);
		expect(redirect.hash).toBe('');

		const refused = await authorise(harness, { state, response_type: 'nonsense' });
		expect(refused.headers.get('location')).not.toMatch(/[\r\n<>"]/);
		expect(refused.headers.get('set-cookie')).toBeNull();
	});
});

describe('swapping a code', () => {
	it.each([
		['another verifier', { code_verifier: 'w'.repeat(43) }],
		['a verifier that is too short', { code_verifier: 'v'.repeat(42) }],
		['the challenge as the verifier', { code_verifier: CodeChallenge }],
		['another app', { client_id: claudeCodeId }],
		['another redirect address', { redirect_uri: `${claudeCallback}/` }],
	])('fails with %s, and uses the code up', async (_name, changes) => {
		const harness = await start();
		const code = await getCode(harness);
		await expectError(await swap(harness, code, changes), 'invalid_grant');
		await expectError(await swap(harness, code), 'invalid_grant');
		expect(await listConnections(harness)).toEqual([]);
	});

	it.each([
		['code_verifier', 'invalid_request', 400],
		['redirect_uri', 'invalid_request', 400],
		['client_id', 'invalid_client', 401],
	])('needs %s', async (name, error, status) => {
		const harness = await start();
		const code = await getCode(harness);
		await expectError(await swap(harness, code, { [name]: '' }), error, status);
	});

	it('fails for another resource', async () => {
		const harness = await start();
		const code = await getCode(harness);
		await expectError(
			await swap(harness, code, { resource: 'https://chart.test/' }),
			'invalid_target',
		);
	});

	it('fails after a minute', async () => {
		const harness = await start();
		const code = await getCode(harness);
		harness.advance(Minute);
		await expectError(await swap(harness, code), 'invalid_grant');
	});

	it('twice ends the connection the first one made', async () => {
		const harness = await start();
		const code = await getCode(harness);
		const tokens = (await (await swap(harness, code)).json()) as TokenResponse;
		harness.advance(Hour / 2);
		await expectError(await swap(harness, code), 'invalid_grant');
		expect(harness.access.verifyBearer(tokens.access_token)).toBeNull();
		await expectError(await refresh(harness, tokens.refresh_token), 'invalid_grant');
		expect(await listConnections(harness)).toEqual([]);
	});

	it('takes only a form, and only the two grants on offer', async () => {
		const harness = await start();
		const json = await harness.call('/oauth/token', { body: { grant_type: 'refresh_token' } });
		await expectError(json, 'invalid_request');
		await expectError(
			await harness.sendForm('/oauth/token', {
				grant_type: 'client_credentials',
				client_id: claudeId,
			}),
			'unsupported_grant_type',
		);
	});
});

describe('keeping a connection going', () => {
	it('lasts an hour for each access token', async () => {
		const harness = await start();
		const tokens = await connect(harness);
		harness.advance(Hour - Second);
		expect(harness.access.verifyBearer(tokens.access_token)).not.toBeNull();
		harness.advance(Second);
		expect(harness.access.verifyBearer(tokens.access_token)).toBeNull();
		const next = await refreshed(harness, tokens.refresh_token);
		expect(harness.access.verifyBearer(next.access_token)).not.toBeNull();
	});

	it('goes on for as long as it is refreshed every 60 days', async () => {
		const harness = await start();
		let { refresh_token: token } = await connect(harness);
		for (let month = 0; month < 6; month++) {
			harness.advance(59 * Day);
			harness.access.removeExpired();
			({ refresh_token: token } = await refreshed(harness, token));
		}
		harness.advance(60 * Day);
		await expectError(await refresh(harness, token), 'invalid_grant');
	});

	it('ends when an old refresh token turns up again', async () => {
		const harness = await start();
		const first = await connect(harness);
		const second = await refreshed(harness, first.refresh_token);
		harness.advance(31 * Second);
		await expectError(await refresh(harness, first.refresh_token), 'invalid_grant');
		expect(harness.access.verifyBearer(second.access_token)).toBeNull();
		await expectError(await refresh(harness, second.refresh_token), 'invalid_grant');
	});

	it('survives an app asking again because the answer was lost', async () => {
		const harness = await start();
		const first = await connect(harness);
		await refreshed(harness, first.refresh_token);
		harness.advance(30 * Second);
		const retried = await refreshed(harness, first.refresh_token);
		harness.advance(Hour);
		const next = await refreshed(harness, retried.refresh_token);
		expect(harness.access.verifyBearer(next.access_token)).not.toBeNull();
	});

	it('does not let a thief and the app both carry on from one retry', async () => {
		const harness = await start();
		const first = await connect(harness);
		const app = await refreshed(harness, first.refresh_token);
		const thief = await refreshed(harness, first.refresh_token);
		const stolen = await refreshed(harness, thief.refresh_token);
		await expectError(await refresh(harness, app.refresh_token), 'invalid_grant');
		expect(harness.access.verifyBearer(stolen.access_token)).toBeNull();
		await expectError(await refresh(harness, stolen.refresh_token), 'invalid_grant');
	});

	it('does not accept a retry once the answer has clearly arrived', async () => {
		const harness = await start();
		const first = await connect(harness);
		const second = await refreshed(harness, first.refresh_token);
		await refreshed(harness, second.refresh_token);
		await expectError(await refresh(harness, first.refresh_token), 'invalid_grant');
		expect(await listConnections(harness)).toEqual([]);
	});

	it('belongs to one app, and does not take an access token for a refresh token', async () => {
		const harness = await start();
		const tokens = await connect(harness);
		await expectError(
			await refresh(harness, tokens.refresh_token, { client_id: claudeCodeId }),
			'invalid_grant',
		);
		await expectError(await refresh(harness, tokens.access_token), 'invalid_grant');
		expect(harness.access.verifyBearer(tokens.access_token)).not.toBeNull();
	});

	it('can hand out an access token that only reads', async () => {
		const harness = await start();
		const tokens = await connect(harness);
		const response = await refresh(harness, tokens.refresh_token, { scope: 'read' });
		const narrow = (await response.json()) as TokenResponse;
		expect(harness.access.verifyBearer(narrow.access_token)?.scope).toBe('read');
		expect((await refreshed(harness, narrow.refresh_token)).scope).toBe('read write');
	});
});

describe('ending a connection', () => {
	it('works from the settings page at once', async () => {
		const harness = await start();
		const tokens = await connect(harness);
		const [connection] = await listConnections(harness);
		const { cookie } = harness;
		const path = `/api/connections/${connection?.id}`;
		expect((await harness.call(path, { method: 'DELETE', cookie })).status).toBe(204);
		expect(harness.access.verifyBearer(tokens.access_token)).toBeNull();
		await expectError(await refresh(harness, tokens.refresh_token), 'invalid_grant');
		expect((await harness.call(path, { method: 'DELETE', cookie })).status).toBe(404);
	});

	it('works from the app, for its own tokens only', async () => {
		const harness = await start();
		const tokens = await connect(harness);
		const revoke = (token: string, clientId = claudeId) =>
			harness.sendForm('/oauth/revoke', { token, client_id: clientId });

		expect((await revoke('chr_unknown')).status).toBe(200);
		expect((await revoke(tokens.refresh_token, claudeCodeId)).status).toBe(200);
		expect(harness.access.verifyBearer(tokens.access_token)).not.toBeNull();

		expect((await revoke(tokens.access_token)).status).toBe(200);
		expect(harness.access.verifyBearer(tokens.access_token)).toBeNull();
		const next = await refreshed(harness, tokens.refresh_token);
		expect((await revoke(next.refresh_token)).status).toBe(200);
		expect(harness.access.verifyBearer(next.access_token)).toBeNull();
		expect(await listConnections(harness)).toEqual([]);
	});
});

describe('apps that describe themselves', () => {
	it.each([
		'https://claude.ai/oauth/made-up',
		'https://claude.ai/oauth/mcp-oauth-client-metadata/confidential_client',
		'https://claude.ai/oauth/mcp-oauth-client-metadata?x=1',
		'https://evil.com/oauth/client',
		'https://claude.ai.evil.com/oauth/client',
		'https://claude.ai@evil.com/oauth/client',
		'https://evil.com@claude.ai/oauth/client',
		'https://claude.ai:8443/oauth/client',
		'http://claude.ai/oauth/client',
		'https://claude.ai/',
		'https://claude.ai/oauth/../client',
		'https://claude.ai/oauth/client#x',
		'https://127.0.0.1/client',
		'file:///etc/passwd',
	])('are not fetched from %s', async (id) => {
		const fetchDescription = answerWith({});
		const harness = await start({ fetch: fetchDescription });
		expect((await authorise(harness, { client_id: id })).status).toBe(400);
		expect(fetchDescription).not.toHaveBeenCalled();
	});

	it('are fetched without following redirects, with a time limit, and then remembered', async () => {
		const fetchDescription = answerWith(descriptions);
		const harness = await start({ fetch: fetchDescription });
		readRequestId(await authorise(harness));
		readRequestId(await authorise(harness));
		expect(fetchDescription).toHaveBeenCalledTimes(1);
		expect(fetchDescription.mock.calls[0]?.[1]).toMatchObject({
			redirect: 'error',
			signal: expect.any(AbortSignal),
		});
		harness.advance(Hour);
		readRequestId(await authorise(harness));
		expect(fetchDescription).toHaveBeenCalledTimes(2);
	});

	it('still work after a stranger has asked for many that do not exist', async () => {
		const harness = await start();
		for (let index = 0; index < 29; index++) {
			await authorise(harness, { client_id: `https://claude.ai/oauth/${index}` });
		}
		readRequestId(await authorise(harness));
	});

	it('are asked for once when many people ask, and not again soon after a failure', async () => {
		const fetchDescription = answerWith({});
		const harness = await start({ fetch: fetchDescription });
		const answers = await Promise.all(Array.from({ length: 5 }, () => authorise(harness)));
		expect(answers.map(({ status }) => status)).toEqual([502, 502, 502, 502, 502]);
		harness.advance(29 * Second);
		expect((await authorise(harness)).status).toBe(502);
		expect(fetchDescription).toHaveBeenCalledTimes(1);

		fetchDescription.mockImplementation(answerWith(descriptions));
		harness.advance(Second);
		readRequestId(await authorise(harness));
	});

	it.each([
		['is for another app', { ...descriptions[claudeId], client_id: claudeCodeId }],
		[
			'needs a secret',
			{ ...descriptions[claudeId], token_endpoint_auth_method: 'private_key_jwt' },
		],
		['has nowhere safe to go', { ...descriptions[claudeId], redirect_uris: ['http://evil.com/'] }],
		['is not JSON', '<html>'],
		['is huge', JSON.stringify({ ...descriptions[claudeId], padding: 'x'.repeat(70_000) })],
		['is missing', undefined],
	])('are refused when the description %s', async (_name, description) => {
		const harness = await start({ fetch: answerWith({ [claudeId]: description }) });
		const response = await authorise(harness);
		expect(response.status).toBeGreaterThanOrEqual(400);
		expect(response.headers.get('location')).toBeNull();
		expect(harness.db.select().from(OauthClientsTable).all()).toEqual([]);
	});
});

describe('apps that register themselves', () => {
	it('get an id and no secret', async () => {
		const harness = await start();
		const response = await register(harness, {
			client_name: 'Inspector',
			redirect_uris: ['http://localhost:6274/callback'],
			token_endpoint_auth_method: 'client_secret_basic',
		});
		expect(response.status).toBe(201);
		const client = (await response.json()) as Record<string, unknown>;
		expect(client).toMatchObject({
			client_name: 'Inspector',
			token_endpoint_auth_method: 'none',
		});
		expect(client).not.toHaveProperty('client_secret');
	});

	it.each([
		['http://evil.com/callback'],
		['http://localhost.evil.com/callback'],
		['https://user:pass@app.example/callback'],
		['https://app.example/callback#x'],
		['javascript:alert(1)'],
		['data:text/html,x'],
		['cursor://callback'],
		['https://app.example/call back'],
		['https:app.example/callback'],
	])('cannot be sent to %s', async (redirect) => {
		const harness = await createAccessHarness();
		await expectError(
			await register(harness, { redirect_uris: ['https://fine.example/', redirect] }),
			'invalid_redirect_uri',
		);
	});

	it('have names that cannot hide or reorder what the owner reads', async () => {
		const harness = await start();
		const response = await register(harness, {
			client_name: `  Claude\u202e\u0000\r\nSet-Cookie:\u200b <b>x</b>${'!'.repeat(500)}`,
			redirect_uris: ['https://app.example/callback'],
		});
		expect(response.headers.get('set-cookie')).toBeNull();
		const { client_id: id, client_name: name } = (await response.json()) as Record<string, string>;
		expect(name).toMatch(/^Claude Set-Cookie: <b>x<\/b>!+$/);
		expect(name).toHaveLength(100);

		const request = readRequestId(
			await authorise(harness, { client_id: id, redirect_uri: 'https://app.example/callback' }),
		);
		const shown = await harness.call(`/api/oauth/requests/${request}`, { cookie: harness.cookie });
		expect(shown.headers.get('content-type')).toContain('application/json');
		expect(await shown.json()).toMatchObject({ appName: name, returnsTo: 'app.example' });
	});

	it('cannot register without end from one address', async () => {
		const harness = await start();
		for (let index = 0; index < 20; index++) await registerApp(harness);
		const limited = await register(harness, { redirect_uris: ['https://app.example/callback'] });
		expect(limited.headers.get('retry-after')).toBe('3600');
		await expectError(limited, 'temporarily_unavailable', 429);
	});

	it('make room for a new one by dropping the oldest nobody let in', async () => {
		const harness = await start();
		const isKnown = async (id: string): Promise<boolean> => {
			const app = { client_id: id, redirect_uri: 'https://app.example/callback' };
			return (await authorise(harness, app)).status === 302;
		};
		const flood = async (total: number, network: number): Promise<void> => {
			for (let index = 0; index < total; index++) {
				const body = { redirect_uris: ['https://evil.example/'] };
				const response = await register(harness, body, `198.51.${network}.${index % 250}`);
				expect(response.status).toBe(201);
			}
		};
		const approved = await registerApp(harness);
		const app = { client_id: approved, redirect_uri: 'https://app.example/callback' };
		await swap(harness, await getCode(harness, app), app);
		const untouched = await registerApp(harness);
		const waiting = await registerApp(harness);
		expect(await isKnown(waiting)).toBe(true);
		harness.advance(Second);

		await flood(250, 100);
		expect(harness.db.select().from(OauthClientsTable).all()).toHaveLength(201);
		harness.advance(Second);
		const fresh = await registerApp(harness);
		expect(await isKnown(fresh)).toBe(true);
		expect(await isKnown(approved)).toBe(true);
		expect(await isKnown(waiting)).toBe(true);
		expect(await isKnown(untouched)).toBe(false);
	});

	it('are forgotten after a day unless the owner let them in', async () => {
		const harness = await start();
		const used = await registerApp(harness);
		await registerApp(harness);
		const app = { client_id: used, redirect_uri: 'https://app.example/callback' };
		const response = await swap(harness, await getCode(harness, app), app);
		const tokens = (await response.json()) as TokenResponse;
		harness.advance(Day);
		harness.access.removeExpired();
		const known = harness.db.select().from(OauthClientsTable).all();
		expect(known.map(({ id }) => id)).toEqual([used]);

		harness.advance(60 * Day);
		harness.access.removeExpired();
		expect(harness.access.verifyBearer(tokens.access_token)).toBeNull();
		readRequestId(await authorise(harness, app));
	});
});

it('limits how many requests one address can leave waiting', async () => {
	const harness = await start();
	for (let index = 0; index < 30; index++) readRequestId(await authorise(harness));
	const response = await authorise(harness);
	expect(response.status).toBe(429);
	expect(response.headers.get('retry-after')).toBe('600');
	harness.advance(10 * Minute);
	readRequestId(await authorise(harness));
});

it('does not count the owner with strangers at the same address', async () => {
	const harness = await start({ trustProxy: false });
	for (let index = 0; index < 31; index++) await authorise(harness);
	expect((await authorise(harness)).status).toBe(429);
	const query = new URLSearchParams({
		response_type: 'code',
		client_id: claudeId,
		redirect_uri: claudeCallback,
		code_challenge: CodeChallenge,
		code_challenge_method: 'S256',
	});
	readRequestId(await harness.call(`/oauth/authorize?${query}`, { cookie: harness.cookie }));
});

it('drops the oldest waiting request when there are too many', async () => {
	const harness = await start();
	const ask = async (index: number): Promise<string> => {
		harness.advance(Second);
		const query = new URLSearchParams({
			response_type: 'code',
			client_id: claudeId,
			redirect_uri: claudeCallback,
			code_challenge: CodeChallenge,
			code_challenge_method: 'S256',
		});
		const address = `198.51.100.${index % 250}`;
		return readRequestId(await harness.call(`/oauth/authorize?${query}`, { address }));
	};
	const first = await ask(0);
	for (let index = 1; index < 500; index++) await ask(index);
	const latest = await ask(500);
	const waiting = harness.db.select().from(OauthRequestsTable).all();
	expect(waiting).toHaveLength(500);
	expect(waiting.map(({ id }) => id)).not.toContain(first);
	expect(waiting.map(({ id }) => id)).toContain(latest);
});

it('clears away what has expired, and keeps what still works', async () => {
	const harness = await start();
	const old = await connect(harness);
	harness.advance(59 * Day);
	const live = await connect({ ...harness, cookie: await harness.signIn() });
	readRequestId(await authorise(harness));
	harness.advance(Day + Minute);
	harness.access.removeExpired();

	expect(harness.db.select().from(OauthRequestsTable).all()).toEqual([]);
	expect(harness.db.select().from(OauthCodesTable).all()).toEqual([]);
	expect(harness.db.select().from(OauthGrantsTable).all()).toHaveLength(1);
	expect(harness.db.select().from(OauthTokensTable).all()).toHaveLength(1);
	await expectError(await refresh(harness, old.refresh_token), 'invalid_grant');
	await refreshed(harness, live.refresh_token);
});
