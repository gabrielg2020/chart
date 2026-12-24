import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { CookieOptions } from 'hono/utils/cookie';
import {
	type AccessService,
	DeviceLifeInMs,
	LongestSessionInMs,
} from '../services/access/index.ts';
import { ForbiddenError, InvalidRequestError, UnauthorisedError } from '../utils/errors.ts';

export interface OwnerEnv {
	Variables: {
		/** Set by `requireOwner`. */
		sessionId: string;
	};
}

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Called by apps rather than our own pages. None of them reads the session cookie. */
const openPaths = new Set(['/oauth/token', '/oauth/register', '/oauth/revoke', '/mcp']);

/** Lets only a signed-in owner through. */
export function requireOwner(access: AccessService): MiddlewareHandler<OwnerEnv> {
	return async (c, next) => {
		const sessionId = findSession(c, access);
		if (sessionId === null) throw new UnauthorisedError('No live session');
		c.set('sessionId', sessionId);
		await next();
	};
}

/**
 * Stops another website from using the owner's cookie. Goes in front of every route, and also covers
 * signing in, so that nobody can be signed in to someone else's session without noticing.
 */
export function guardOrigin(publicUrl: string): MiddlewareHandler {
	return async (c, next) => {
		if (!safeMethods.has(c.req.method) && !openPaths.has(c.req.path)) {
			const origin = c.req.header('origin');
			const isOurs =
				origin === undefined
					? c.req.header('sec-fetch-site') === 'same-origin'
					: origin === publicUrl;
			if (!isOurs) {
				throw new ForbiddenError(
					`Request from ${origin ?? 'an unknown origin'}`,
					'That request came from another website.',
					'WRONG_ORIGIN',
				);
			}
			if (!isJsonOrEmpty(c)) throw new InvalidRequestError('Request body is not JSON');
		}
		await next();
	};
}

export function findSession(c: Context, access: AccessService): string | null {
	const secret = readSessionCookie(c, access);
	return secret === undefined ? null : access.sessions.use(secret);
}

export function readSessionCookie(c: Context, access: AccessService): string | undefined {
	return readCookie(c, access, 'session');
}

export function writeSessionCookie(c: Context, access: AccessService, secret: string): void {
	// The server ends idle sessions itself, so the cookie can simply last as long as one ever may.
	writeCookie(c, access, 'session', secret, LongestSessionInMs);
}

export function clearSessionCookie(c: Context, access: AccessService): void {
	clearCookie(c, access, 'session');
}

/** Kept after signing out, to tell the owner's browsers from those of strangers. */
export function readDeviceCookie(c: Context, access: AccessService): string | undefined {
	return readCookie(c, access, 'device');
}

export function writeDeviceCookie(c: Context, access: AccessService, secret: string): void {
	writeCookie(c, access, 'device', secret, DeviceLifeInMs);
}

export function clearDeviceCookie(c: Context, access: AccessService): void {
	clearCookie(c, access, 'device');
}

type CookieKind = 'session' | 'device';

function readCookie(c: Context, access: AccessService, kind: CookieKind): string | undefined {
	return getCookie(c, describeCookie(access, kind).name) || undefined;
}

function writeCookie(
	c: Context,
	access: AccessService,
	kind: CookieKind,
	secret: string,
	lifeInMs: number,
): void {
	const { name, options } = describeCookie(access, kind);
	setCookie(c, name, secret, { ...options, maxAge: lifeInMs / 1_000 });
}

function clearCookie(c: Context, access: AccessService, kind: CookieKind): void {
	const { name, options } = describeCookie(access, kind);
	deleteCookie(c, name, options);
}

/** Browsers only accept the `__Host-` name over https, where it stops a subdomain planting a cookie. */
function describeCookie(
	access: AccessService,
	kind: CookieKind,
): { name: string; options: CookieOptions } {
	const secure = access.publicUrl.startsWith('https://');
	return {
		name: `${secure ? '__Host-' : ''}chart_${kind}`,
		options: { httpOnly: true, sameSite: 'Lax', path: '/', secure },
	};
}

function isJsonOrEmpty(c: Context): boolean {
	const type = c.req.header('content-type');
	if (type !== undefined) return /^application\/json\s*(;|$)/i.test(type);
	const length = c.req.header('content-length');
	return (length === undefined || length === '0') && !c.req.header('transfer-encoding');
}
