import type { MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { ServiceError } from '../utils/errors.ts';

const kilobyte = 1024;
const megabyte = 1024 * kilobyte;

function limitTo(maxSize: number): MiddlewareHandler {
	return bodyLimit({
		maxSize,
		onError: () => {
			throw new ServiceError(
				`Request body is over ${maxSize} bytes`,
				'REQUEST_TOO_LARGE',
				413,
				'That is too much to send at once.',
			);
		},
	});
}

const limits: { path: RegExp; limit: MiddlewareHandler }[] = [
	{ path: /^\/api\/(import|charts|layout)$/, limit: limitTo(12 * megabyte) },
	// Undoing the removal of a page sends all of it back, so a change can be as big as a chart.
	{ path: /^\/api\/charts\/[^/]+\/operations$/, limit: limitTo(12 * megabyte) },
	// Every kind of agent request arrives here, including whole diagrams to import.
	{ path: /^\/mcp$/, limit: limitTo(4 * megabyte) },
];
const usualLimit = limitTo(64 * kilobyte);

export const limitBody: MiddlewareHandler = (c, next) => {
	const { limit } = limits.find(({ path }) => path.test(c.req.path)) ?? { limit: usualLimit };
	return limit(c, next);
};
