export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500 | 502 | 503;

export class ServiceError extends Error {
	constructor(
		/** Technical detail, for the log only. */
		message: string,
		public readonly code: string,
		public readonly status: ErrorStatus,
		/** Plain English, sent to the browser or agent. */
		public readonly userMessage: string,
	) {
		super(message);
		this.name = new.target.name;
	}
}

export class InvalidRequestError extends ServiceError {
	constructor(
		message: string,
		userMessage = 'That request was not understood.',
		code = 'INVALID_REQUEST',
	) {
		super(message, code, 400, userMessage);
	}
}

export class UnauthorisedError extends ServiceError {
	constructor(message: string, userMessage = 'Sign in to continue.', code = 'UNAUTHORISED') {
		super(message, code, 401, userMessage);
	}
}

export class ForbiddenError extends ServiceError {
	constructor(message: string, userMessage = 'You cannot do that.', code = 'FORBIDDEN') {
		super(message, code, 403, userMessage);
	}
}

export class NotFoundError extends ServiceError {
	constructor(message: string, userMessage = 'There is nothing here.', code = 'NOT_FOUND') {
		super(message, code, 404, userMessage);
	}
}

export class ConflictError extends ServiceError {
	constructor(message: string, userMessage: string, code = 'CONFLICT') {
		super(message, code, 409, userMessage);
	}
}

export class TooManyRequestsError extends ServiceError {
	constructor(
		message: string,
		userMessage = 'Too many attempts. Wait a little and try again.',
		/** Sent as `Retry-After`. */
		public readonly retryAfterInSeconds: number | null = null,
		code = 'TOO_MANY_REQUESTS',
	) {
		super(message, code, 429, userMessage);
	}
}

/** The server is fine but has as much to do as it will take on. */
export class BusyError extends ServiceError {
	constructor(
		message: string,
		userMessage: string,
		/** Sent as `Retry-After`. */
		public readonly retryAfterInSeconds: number,
		code = 'BUSY',
	) {
		super(message, code, 503, userMessage);
	}
}
