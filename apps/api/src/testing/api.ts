import type { Hono } from 'hono';
import pino from 'pino';
import type { OwnerEnv } from '../middleware/access.ts';
import { type AppDependencies, createApp } from '../routes/app.ts';
import { AccessService } from '../services/access/index.ts';
import { createPictures } from '../services/pictures.ts';
import { DefaultAssetPaths } from '../services/render.ts';
import { createTestServices, TestPublicUrl, type TestServices } from './fixtures.ts';

/** One pair of threads for a whole test file, because each takes most of a second to start. */
const pictures = createPictures(DefaultAssetPaths);
const packages = `${import.meta.dirname}/../../../../packages`;

export interface TestApi extends TestServices {
	access: AccessService;
	app: Hono<OwnerEnv>;
	/** The id of the session that `asOwner` uses. */
	sessionId: string;
	asOwner(path: string, options?: TestRequest): Promise<Response>;
	asStranger(path: string, options?: TestRequest): Promise<Response>;
}

export interface TestRequest {
	method?: string;
	/** Sent as JSON. */
	body?: unknown;
	headers?: Record<string, string>;
}

/** The whole app without a server, with somebody already signed in. */
export function createTestApi(overrides: Partial<AppDependencies> = {}): TestApi {
	const services = createTestServices();
	const access = new AccessService({
		db: services.connection.db,
		publicUrl: TestPublicUrl,
		clock: services.clock.now,
	});
	const app = createApp({
		charts: services.charts,
		access,
		pictures,
		config: { publicUrl: TestPublicUrl, isProduction: false },
		logger: pino({ level: 'silent' }),
		assets: {
			webDir: '/nowhere',
			iconsDir: `${packages}/catalogue/icons`,
			fontsDir: `${packages}/diagram/fonts`,
		},
		...overrides,
	});
	const session = access.sessions.start('Test browser');

	const send = async (
		path: string,
		{ method = 'GET', body, headers = {} }: TestRequest = {},
	): Promise<Response> =>
		app.request(path, {
			method,
			headers: {
				...(method === 'GET' ? {} : { origin: TestPublicUrl }),
				...(body === undefined ? {} : { 'content-type': 'application/json' }),
				...headers,
			},
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		});
	return {
		...services,
		access,
		app,
		sessionId: session.id,
		asOwner: (path, options = {}) =>
			send(path, {
				...options,
				headers: { cookie: `chart_session=${session.secret}`, ...options.headers },
			}),
		asStranger: send,
	};
}
