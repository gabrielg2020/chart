import { z } from 'zod';

export const ErrorResponseSchema = z.object({
	error: z.object({
		/** Upper snake case, for code to act on. */
		code: z.string(),
		/** Plain English, safe to show. */
		message: z.string(),
	}),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
