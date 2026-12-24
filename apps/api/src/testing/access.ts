import { createHash } from 'node:crypto';
import { Hono } from 'hono';
import { pino } from 'pino';
import { SettingsTable } from '../database/schema.ts';
import { guardOrigin } from '../middleware/access.ts';
import { authRoutes } from '../routes/auth.ts';
import { createErrorHandler } from '../routes/errors.ts';
import { oauthRoutes } from '../routes/oauth.ts';
import { tokenRoutes } from '../routes/tokens.ts';
import { AccessService } from '../services/access/index.ts';
import { hashPassword } from '../services/access/passwordHash.ts';
import { openTestDatabase } from './database.ts';

export const OwnerPassword = 'correct horse battery';
export const Second = 1_000;
export const Minute = 60 * Second;
export const Hour = 60 * Minute;
export const Day = 24 * Hour;

export const CodeVerifier = 'v'.repeat(43);
export const CodeChallenge = createHash('sha256').update(CodeVerifier).digest('base64url');

/** Proper settings would make every test slow. The hash carries its own, so these are used. */
const cheapCost = { memory: 64, passes: 1, parallelism: 1 };

export interface Call {
	method?: string;
	body?: unknown;
	cookie?: string | undefined;
	address?: string;
	headers?: Record<string, string>;
}

export interface HarnessOptions {
	publicUrl?: string;
	trustProxy?: boolean;
	withPassword?: boolean;
	fetch?: typeof fetch;
}

/** The access routes on a database of their own, with a clock that only moves when told to. */
export async function createAccessHarness(options: HarnessOptions = {}) {
	const { publicUrl = 'https://chart.test', trustProxy = true, withPassword = true } = options;
	const { db, sqlite } = openTestDatabase();
	let now = Date.parse('2026-03-01T12:00:00.000Z');
	const access = new AccessService({
		db,
		publicUrl,
		trustProxy,
		clock: () => new Date(now),
		fetch: options.fetch ?? (() => Promise.reject(new TypeError('No network in tests'))),
	});
	if (withPassword) {
		const value = await hashPassword(OwnerPassword, cheapCost);
		db.insert(SettingsTable).values({ key: 'password_hash', value, updatedAt: '' }).run();
	}

	const app = new Hono();
	app.use(guardOrigin(publicUrl));
	app.route('/', authRoutes(access));
	app.route('/', tokenRoutes(access));
	app.route('/', oauthRoutes(access));
	app.onError(createErrorHandler(pino({ level: 'silent' })));

	/** Sends what our own page would, unless told otherwise. */
	async function call(path: string, { body, cookie, address, ...rest }: Call = {}) {
		const method = rest.method ?? (body === undefined ? 'GET' : 'POST');
		const headers: Record<string, string> = {
			'cf-connecting-ip': address ?? '203.0.113.7',
			...(method === 'GET' ? {} : { origin: publicUrl }),
			...(body === undefined ? {} : { 'content-type': 'application/json' }),
			...(cookie === undefined ? {} : { cookie }),
			...rest.headers,
		};
		return await app.request(`${publicUrl}${path}`, {
			method,
			headers,
			...(body === undefined
				? {}
				: { body: typeof body === 'string' ? body : JSON.stringify(body) }),
		});
	}

	function sendForm(path: string, fields: Record<string, string>) {
		return call(path, {
			method: 'POST',
			body: new URLSearchParams(fields).toString(),
			headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://claude.ai' },
		});
	}

	/** Signs in and returns the cookie to send from then on. */
	async function signIn(call_: Call = {}): Promise<string> {
		const response = await call('/api/auth/sign-in', {
			...call_,
			body: { password: OwnerPassword },
		});
		if (response.status !== 204) throw new Error(`Could not sign in: ${await response.text()}`);
		return readCookie(response);
	}

	return {
		access,
		app,
		db,
		sqlite,
		publicUrl,
		call,
		sendForm,
		signIn,
		advance: (byInMs: number): void => {
			now += byInMs;
		},
	};
}

export type AccessHarness = Awaited<ReturnType<typeof createAccessHarness>>;

/** One cookie from an answer, as the browser would send it back. */
export function readCookie(response: Response, kind: 'session' | 'device' = 'session'): string {
	const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(';')[0] ?? '');
	return cookies.find((cookie) => cookie.includes(`chart_${kind}=`)) ?? '';
}
