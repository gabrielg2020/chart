import type { ErrorResponse } from '@chart/contract';
import { ConversionError } from '@chart/diagram';
import type { ErrorHandler, NotFoundHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { Logger } from 'pino';
import { BusyError, ServiceError, TooManyRequestsError } from '../utils/errors.ts';

export function createErrorBody(code: string, message: string): ErrorResponse {
	return { error: { code, message } };
}

export const answerNotFound: NotFoundHandler = (c) =>
	c.json(createErrorBody('NOT_FOUND', 'There is nothing here.'), 404);

export function createErrorHandler(logger: Logger): ErrorHandler {
	return (error, c) => {
		const requestId = c.get('requestId');
		const details = { err: error, requestId, method: c.req.method, path: c.req.path };
		if (error instanceof ServiceError) {
			const isExpected = error.status < 500 || error instanceof BusyError;
			logger[isExpected ? 'debug' : 'warn'](details, error.message);
			const canWait = error instanceof TooManyRequestsError || error instanceof BusyError;
			if (canWait && error.retryAfterInSeconds !== null) {
				c.header('Retry-After', String(error.retryAfterInSeconds));
			}
			return c.json(createErrorBody(error.code, error.userMessage), error.status);
		}
		if (error instanceof ConversionError) {
			logger.debug(details, error.message);
			return c.json(createErrorBody(error.code, error.userMessage), 400);
		}
		if (error instanceof HTTPException && error.status < 500) {
			logger.debug(details, 'Request refused');
			return c.json(
				createErrorBody('INVALID_REQUEST', 'That request was not understood.'),
				error.status,
			);
		}
		logger.error(details, 'Request failed');
		return c.json(
			createErrorBody('INTERNAL_ERROR', 'Something went wrong on the server. Try again.'),
			500,
		);
	};
}
