import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type MiddlewareHandler } from 'hono';
import { etag } from 'hono/etag';
import type { AssetsConfig } from '../config/types.ts';
import { answerNotFound } from './errors.ts';

const forADay = 'public, max-age=86400';
const forEver = 'public, max-age=31536000, immutable';
const checkedEveryTime = 'no-cache';

/** Addresses that belong to the server, and so must never answer with the app's page. */
const serverPaths = /^\/(api|oauth|mcp|\.well-known)(\/|$)/;

function serveFolder(prefix: string, root: string, caching: string): MiddlewareHandler {
	return serveStatic({
		root,
		rewriteRequestPath: (path) => path.slice(prefix.length),
		onFound: (_path, c) => c.header('Cache-Control', caching),
	});
}

function looksLikeFile(path: string): boolean {
	return /\.[^/]+$/.test(path);
}

/** Pictures and fonts, which the web app and exports share. Needed in development too. */
export function sharedAssetRoutes({ iconsDir, fontsDir }: AssetsConfig): Hono {
	const app = new Hono();
	app.get('/icons/*', etag(), serveFolder('/icons', iconsDir, forADay), answerNotFound);
	app.get('/fonts/*', etag(), serveFolder('/fonts', fontsDir, forADay), answerNotFound);
	return app;
}

/** The built web app. Register it last, because it answers any address that is left. */
export function webAppRoutes({ webDir }: AssetsConfig): Hono {
	const app = new Hono();
	const sendFile = serveFolder('', webDir, forADay);
	const sendPage = serveStatic({
		root: webDir,
		path: 'index.html',
		onFound: (_path, c) => c.header('Cache-Control', checkedEveryTime),
	});
	const sendAppPage: MiddlewareHandler = async (c, next) => {
		if (serverPaths.test(c.req.path)) return answerNotFound(c);
		const isPage = c.req.path === '/index.html' || !looksLikeFile(c.req.path);
		return isPage ? sendPage(c, next) : next();
	};
	app.get('/assets/*', serveFolder('', webDir, forEver), answerNotFound);
	app.get('*', etag(), sendAppPage, sendFile, answerNotFound);
	return app;
}
