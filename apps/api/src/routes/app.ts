import { Hono } from 'hono';
import type { Logger } from 'pino';
import type { ApplicationConfig, AssetsConfig } from '../config/types.ts';
import type { McpEndpoint } from '../mcp/server.ts';
import { guardOrigin, type OwnerEnv, requireOwner } from '../middleware/access.ts';
import type { AccessService } from '../services/access/index.ts';
import type { ChartService } from '../services/charts.ts';
import type { Pictures } from '../services/pictures.ts';
import { sharedAssetRoutes, webAppRoutes } from './assets.ts';
import { authRoutes } from './auth.ts';
import { limitBody } from './bodyLimits.ts';
import { chartRoutes } from './charts.ts';
import { answerNotFound, createErrorHandler } from './errors.ts';
import { setSafeHeaders } from './headers.ts';
import { oauthRoutes } from './oauth.ts';
import { isPublicApiRoute } from './publicRoutes.ts';
import { sharedRoutes } from './shared.ts';
import { tokenRoutes } from './tokens.ts';

export interface AppDependencies {
	charts: ChartService;
	access: AccessService;
	pictures: Pictures;
	config: Pick<ApplicationConfig, 'publicUrl' | 'isProduction'>;
	logger: Logger;
	assets: AssetsConfig;
	mcp?: Pick<McpEndpoint, 'refuse' | 'fetch'>;
	/** How often an open event stream is checked and kept alive. */
	heartbeatInMs?: number;
	/** Ends every open event stream, because the server cannot close while one is running. */
	stopping?: AbortSignal;
}

declare module 'hono' {
	interface ContextVariableMap {
		requestId: string;
	}
}

export function createApp({
	charts,
	access,
	pictures,
	config,
	logger,
	assets,
	mcp,
	heartbeatInMs,
	stopping,
}: AppDependencies): Hono<OwnerEnv> {
	const app = new Hono<OwnerEnv>();

	app.use(async (c, next) => {
		const startedAt = performance.now();
		const requestId = crypto.randomUUID();
		c.set('requestId', requestId);
		await next();
		c.header('X-Request-Id', requestId);
		const durationMs = Math.round(performance.now() - startedAt);
		logger.debug(
			{ requestId, method: c.req.method, path: c.req.path, status: c.res.status, durationMs },
			'Request handled',
		);
	});
	app.use(setSafeHeaders);
	app.use(guardOrigin(config.publicUrl));

	const ownerOnly = requireOwner(access);
	app.use('/api/*', (c, next) =>
		isPublicApiRoute(c.req.method, c.req.path) ? next() : ownerOnly(c, next),
	);
	app.use((c, next) => (c.req.path === '/mcp' ? next() : limitBody(c, next)));

	app.get('/api/health', (c) => c.json({ status: 'ok' }));
	app.route('/', authRoutes(access));
	app.route('/', tokenRoutes(access));
	app.route('/', oauthRoutes(access));
	app.route(
		'/',
		chartRoutes({ charts, pictures: pictures.owner, access, heartbeatInMs, stopping }),
	);
	app.route(
		'/',
		sharedRoutes({ charts, pictures: pictures.shared, trustProxy: access.trustProxy }),
	);
	if (mcp) {
		// The token is checked before the body is read, so a stranger cannot make the server hold one.
		app.use('/mcp', async (c, next) => (await mcp.refuse(c.req.raw)) ?? next());
		app.all('/mcp', limitBody, (c) => mcp.fetch(c.req.raw));
	}
	app.route('/', sharedAssetRoutes(assets));
	if (config.isProduction) {
		app.route('/', webAppRoutes(assets));
	}

	app.notFound(answerNotFound);
	app.onError(createErrorHandler(logger));
	return app;
}
