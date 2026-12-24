import { ErrorResponseSchema } from '@chart/contract';

export class ApiError extends Error {
	constructor(
		message: string,
		public readonly code: string,
		/** Zero when no answer arrived. */
		public readonly status: number,
		public readonly userMessage: string,
		/** Set when the server said how long to wait. */
		public readonly retryAfterInSeconds: number | null = null,
	) {
		super(message);
		this.name = 'ApiError';
	}
}

const unreachableMessage = 'Cannot reach Chart right now. Check your connection and try again.';

export function unreachableError(cause: unknown): ApiError {
	return new ApiError(String(cause), 'UNREACHABLE', 0, unreachableMessage);
}

export function unreadableAnswerError(status: number, cause: unknown): ApiError {
	return new ApiError(
		`Answer does not match the contract: ${String(cause)}`,
		'UNREADABLE_ANSWER',
		status,
		'Chart sent an answer this page does not understand. Reload the page and try again.',
	);
}

function readRetryAfter(header: string | null): number | null {
	if (!header) return null;
	const seconds = /^\d+$/.test(header.trim())
		? Number(header)
		: Math.ceil((Date.parse(header) - Date.now()) / 1_000);
	return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

export async function errorFromResponse(response: Response): Promise<ApiError> {
	const { status } = response;
	const body: unknown = await response.json().catch(() => null);
	const parsed = ErrorResponseSchema.safeParse(body);
	const retryAfter = readRetryAfter(response.headers.get('retry-after'));
	if (parsed.success) {
		const { code, message } = parsed.data.error;
		return new ApiError(`${status} ${code}`, code, status, message, retryAfter);
	}
	// A gateway or proxy answered, not Chart, so there is nothing in it worth showing.
	return new ApiError(
		`${status} without a Chart error body`,
		status >= 502 && status <= 504 ? 'UNREACHABLE' : 'UNEXPECTED_ANSWER',
		status,
		status === 413
			? 'That is too large to send.'
			: status >= 502 && status <= 504
				? unreachableMessage
				: 'Something went wrong. Try again.',
		retryAfter,
	);
}

/** What to show for anything that was caught. */
export function userMessageFor(error: unknown): string {
	return error instanceof ApiError ? error.userMessage : 'Something went wrong. Try again.';
}
