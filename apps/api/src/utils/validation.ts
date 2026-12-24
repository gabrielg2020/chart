import type { z } from 'zod';
import { InvalidRequestError } from './errors.ts';

const libraryWording = /^(Invalid|Too (big|small)|Unrecognized|Expected)/;

/** Wording written for people is used as it is. Anything else says which field it is about. */
export function describeProblem(error: z.ZodError): string {
	const [issue] = error.issues;
	if (!issue) return 'That request was not understood.';
	if (!libraryWording.test(issue.message) || issue.path.length === 0) return issue.message;
	return `${issue.path.join('.')}: ${issue.message}`;
}

export function parseWith<Schema extends z.ZodType>(
	schema: Schema,
	value: unknown,
	code?: string,
): z.output<Schema> {
	const result = schema.safeParse(value);
	if (!result.success) {
		const problem = describeProblem(result.error);
		throw new InvalidRequestError(`Refused by the schema: ${problem}`, problem, code);
	}
	return result.data;
}
