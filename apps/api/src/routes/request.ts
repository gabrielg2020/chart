import type { Context } from 'hono';
import type { z } from 'zod';
import { InvalidRequestError } from '../utils/errors.ts';
import { parseWith } from '../utils/validation.ts';

/**
 * Insisting on the JSON content type also stops other websites posting here from the browser,
 * because they cannot send it without a CORS check this API never passes.
 */
export async function readBody<Schema extends z.ZodType>(
	c: Context,
	schema: Schema,
): Promise<z.output<Schema>> {
	if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) {
		throw new InvalidRequestError('Request body is not application/json');
	}
	let body: unknown;
	try {
		body = await c.req.json();
	} catch (error) {
		if (error instanceof SyntaxError) {
			throw new InvalidRequestError('Request body is not valid JSON');
		}
		throw error;
	}
	return parseWith(schema, body);
}

export function readQuery<Schema extends z.ZodType>(c: Context, schema: Schema): z.output<Schema> {
	return parseWith(schema, c.req.query());
}
