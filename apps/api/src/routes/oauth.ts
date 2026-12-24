import { AnswerConnectionRequestSchema, type AnswerConnectionResponse } from '@chart/contract';
import { type Context, Hono } from 'hono';
import { cors } from 'hono/cors';
import { html } from 'hono/html';
import { z } from 'zod';
import { findSession, type OwnerEnv, requireOwner } from '../middleware/access.ts';
import { clientAddress } from '../middleware/clientAddress.ts';
import { type AccessService, OauthError, type OauthErrorCode } from '../services/access/index.ts';
import { ServiceError, TooManyRequestsError } from '../utils/errors.ts';
import { readBody } from './request.ts';

const pagePolicy = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";
const formType = /^application\/x-www-form-urlencoded\s*(;|$)/i;

export function oauthRoutes(access: AccessService): Hono<OwnerEnv> {
	const app = new Hono<OwnerEnv>();
	const { oauth, clients } = access;
	const owner = requireOwner(access);
	// Apps that run in a browser call these from their own origin. No cookie is read or allowed.
	const anyOrigin = cors();
	app.use('/.well-known/*', anyOrigin);
	app.use('/oauth/*', (c, next) =>
		c.req.path === '/oauth/authorize' ? next() : anyOrigin(c, next),
	);

	app.get('/.well-known/oauth-protected-resource', (c) => c.json(oauth.resourceMetadata()));
	app.get('/.well-known/oauth-protected-resource/mcp', (c) => c.json(oauth.resourceMetadata()));
	app.get('/.well-known/oauth-authorization-server', (c) => c.json(oauth.serverMetadata()));

	app.get('/oauth/authorize', async (c) => {
		c.header('Cache-Control', 'no-store');
		const query = new URL(c.req.url).searchParams;
		// The owner has a count of their own, which nobody else at their address can use up.
		const visitor = findSession(c, access) ? 'owner' : clientAddress(c, access.trustProxy);
		try {
			return c.redirect(await oauth.authorise(query, visitor), 302);
		} catch (error) {
			if (error instanceof ServiceError) return sendProblemPage(c, error);
			throw error;
		}
	});

	app.post('/oauth/register', async (c) => {
		c.header('Cache-Control', 'no-store');
		try {
			const request = await readBody(c, z.unknown());
			return c.json(clients.register(request, clientAddress(c, access.trustProxy)), 201);
		} catch (error) {
			return sendOauthError(c, error, 'invalid_client_metadata');
		}
	});

	app.post('/oauth/token', async (c) => {
		c.header('Cache-Control', 'no-store');
		try {
			return c.json(oauth.grantTokens(await readForm(c)));
		} catch (error) {
			return sendOauthError(c, error, 'invalid_request');
		}
	});

	app.post('/oauth/revoke', async (c) => {
		c.header('Cache-Control', 'no-store');
		try {
			oauth.revoke(await readForm(c));
			return c.body(null, 200);
		} catch (error) {
			return sendOauthError(c, error, 'invalid_request');
		}
	});

	app.get('/api/oauth/requests/:id', owner, (c) => c.json(oauth.getRequest(c.req.param('id'))));

	app.post('/api/oauth/requests/:id', owner, async (c) => {
		const answer = await readBody(c, AnswerConnectionRequestSchema);
		const response: AnswerConnectionResponse = {
			redirectTo: oauth.answerRequest(c.req.param('id'), answer),
		};
		return c.json(response);
	});

	app.get('/api/connections', owner, (c) => c.json({ connections: oauth.listConnections() }));

	app.delete('/api/connections/:id', owner, (c) => {
		oauth.removeConnection(c.req.param('id'));
		return c.body(null, 204);
	});

	return app;
}

async function readForm(c: Context): Promise<URLSearchParams> {
	if (!formType.test(c.req.header('content-type') ?? '')) {
		throw new OauthError('invalid_request', 'Send application/x-www-form-urlencoded.');
	}
	return new URLSearchParams(await c.req.text());
}

/** The shape RFC 6749 asks for, which differs from every other error this API sends. */
function sendOauthError(c: Context, error: unknown, fallback: OauthErrorCode): Response {
	if (!(error instanceof ServiceError)) throw error;
	if (error instanceof TooManyRequestsError && error.retryAfterInSeconds !== null) {
		c.header('Retry-After', String(error.retryAfterInSeconds));
	}
	const code =
		error instanceof OauthError
			? error.oauthCode
			: error.status === 429
				? 'temporarily_unavailable'
				: fallback;
	return c.json({ error: code, error_description: error.userMessage }, error.status);
}

/** For the owner to read, where sending them back to the app would not be safe. */
function sendProblemPage(c: Context, error: ServiceError): Response | Promise<Response> {
	if (error instanceof TooManyRequestsError && error.retryAfterInSeconds !== null) {
		c.header('Retry-After', String(error.retryAfterInSeconds));
	}
	c.header('Content-Security-Policy', pagePolicy);
	c.status(error.status === 401 ? 400 : error.status);
	return c.html(html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Could not connect the app</title>
<style>
:root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif; }
main { max-width: 28rem; margin: 20vh auto 0; padding: 0 1.5rem; }
h1 { font-size: 1.25rem; }
</style>
</head>
<body>
<main>
<h1>Could not connect the app</h1>
<p>${error.userMessage}</p>
<p>Nothing was shared. You can close this page.</p>
</main>
</body>
</html>`);
}
