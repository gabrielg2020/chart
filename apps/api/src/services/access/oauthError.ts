import { type ErrorStatus, ServiceError } from '../../utils/errors.ts';

/** The names RFC 6749, 7009, 7591 and 8707 give to what can go wrong. */
export type OauthErrorCode =
	| 'access_denied'
	| 'invalid_client'
	| 'invalid_client_metadata'
	| 'invalid_grant'
	| 'invalid_redirect_uri'
	| 'invalid_request'
	| 'invalid_scope'
	| 'invalid_target'
	| 'temporarily_unavailable'
	| 'unsupported_grant_type'
	| 'unsupported_response_type';

export class OauthError extends ServiceError {
	constructor(
		public readonly oauthCode: OauthErrorCode,
		/** Sent to the app, and shown to the owner where there is no app to send it to. */
		description: string,
		status: ErrorStatus = oauthCode === 'invalid_client' ? 401 : 400,
		cause?: unknown,
	) {
		super(`${oauthCode}: ${description}`, `OAUTH_${oauthCode.toUpperCase()}`, status, description);
		this.cause = cause;
	}
}
