import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApi, type TestApi } from '../testing/api.ts';
import { TestPublicUrl } from '../testing/fixtures.ts';
import { isPublicApiRoute, PublicRoutes } from './publicRoutes.ts';

let api: TestApi;
let webDir: string;

beforeEach(() => {
	webDir = mkdtempSync(join(tmpdir(), 'chart-routes-test-'));
	mkdirSync(join(webDir, 'assets'));
	writeFileSync(join(webDir, 'index.html'), '<!doctype html>');
	api = createTestApi({
		config: { publicUrl: TestPublicUrl, isProduction: true },
		assets: { webDir, iconsDir: webDir, fontsDir: webDir },
		mcp: { refuse: async () => null, fetch: async () => new Response('mcp') },
	});
});

afterEach(() => {
	api.connection.close();
	rmSync(webDir, { recursive: true });
});

/** Every route with a handler of its own. Middleware is registered for all methods on a `*` path. */
function registeredRoutes(): { method: string; path: string }[] {
	const seen = new Map(
		api.app.routes
			.filter(({ method, path }) => !(method === 'ALL' && path.endsWith('*')))
			.map(({ method, path }) => [`${method} ${path}`, { method, path: path.replace('/*', '*') }]),
	);
	return [...seen.values()].map(({ method, path }) => ({
		method,
		path: path === '*' ? '*' : path.replace(/\*$/, '/*'),
	}));
}

function isListed({ method, path }: { method: string; path: string }): boolean {
	return PublicRoutes.some((route) => route.method === method && route.path === path);
}

describe('routes without a session', () => {
	it('answers 401 for every registered route that is not on the public list', async () => {
		const guarded = registeredRoutes().filter((route) => !isListed(route));
		expect(guarded.length).toBeGreaterThan(25);
		const answers = await Promise.all(
			guarded.map(async ({ method, path }) => {
				const address = path.replace(/:\w+/g, 'anything').replace('*', 'anything');
				const response = await api.asStranger(address, {
					method: method === 'ALL' ? 'GET' : method,
				});
				return `${method} ${path} ${response.status}`;
			}),
		);
		expect(answers.filter((answer) => !answer.endsWith(' 401'))).toEqual([]);
	});

	it('lists only routes that exist', () => {
		const registered = registeredRoutes().map(({ method, path }) => `${method} ${path}`);
		const listed = PublicRoutes.map(({ method, path }) => `${method} ${path}`);
		expect(listed.filter((route) => !registered.includes(route))).toEqual([]);
	});

	it('refuses an address under /api that nobody has written yet, and does not say so', async () => {
		expect((await api.asStranger('/api/something/new')).status).toBe(401);
		expect((await api.asOwner('/api/something/new')).status).toBe(404);
	});

	it.each([
		'/api/shared/token/export/more',
		'/api/shared/token/other',
		'/api/healthy',
		'/api/shared//export',
		'/api/auth/session/../../charts',
		'/api/shared/token%2Fexport/versions',
	])('does not take %s for a public address', (path) => {
		expect(isPublicApiRoute('GET', path)).toBe(false);
	});

	it('goes by the method as well as the address', () => {
		expect(isPublicApiRoute('GET', '/api/shared/token')).toBe(true);
		expect(isPublicApiRoute('HEAD', '/api/shared/token')).toBe(true);
		expect(isPublicApiRoute('DELETE', '/api/shared/token')).toBe(false);
	});
});
