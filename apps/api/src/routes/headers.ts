import type { MiddlewareHandler } from 'hono';

const pagePolicy = [
	"default-src 'self'",
	"img-src 'self' data: blob:",
	"style-src 'self' 'unsafe-inline'",
	"object-src 'none'",
	"base-uri 'none'",
	"form-action 'self'",
	"frame-ancestors 'none'",
].join('; ');

/** For an exported picture, so that opening one straight from our address can never run anything. */
export const SvgPolicy = [
	'sandbox',
	"default-src 'none'",
	"style-src 'unsafe-inline'",
	'img-src data:',
	'font-src data:',
	"frame-ancestors 'none'",
].join('; ');

export const setSafeHeaders: MiddlewareHandler = async (c, next) => {
	await next();
	if (!c.res.headers.has('Content-Security-Policy')) {
		c.header('Content-Security-Policy', pagePolicy);
	}
	c.header('X-Content-Type-Options', 'nosniff');
	c.header('Referrer-Policy', 'same-origin');
	c.header('X-Robots-Tag', 'noindex');
	if (!c.res.headers.has('Cache-Control')) {
		c.header('Cache-Control', 'no-store');
	}
};
