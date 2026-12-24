import { type ErrorStatus, ServiceError } from '../../utils/errors.ts';

export class LayoutError extends ServiceError {
	constructor(
		message: string,
		code = 'LAYOUT_FAILED',
		status: ErrorStatus = 500,
		userMessage = 'This page could not be arranged. Nothing was changed.',
	) {
		super(message, code, status, userMessage);
	}
}

export class LayoutTimeoutError extends LayoutError {
	constructor(message: string) {
		super(
			message,
			'LAYOUT_TOO_SLOW',
			422,
			'Arranging this page took too long, so it was stopped. Nothing was changed.',
		);
	}
}
