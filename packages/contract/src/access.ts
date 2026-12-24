import { IdSchema } from '@chart/diagram';
import { z } from 'zod';

const timestamp = z.iso.datetime();

export const MinimumPasswordLength = 12;
export const NewPasswordSchema = z
	.string()
	.min(MinimumPasswordLength, `Use at least ${MinimumPasswordLength} characters`)
	.max(200);

/** GET /api/auth/session, open to everyone. */
export const SessionResponseSchema = z.object({
	signedIn: z.boolean(),
	/** False until a password has been set from the command line. */
	passwordSet: z.boolean(),
});
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

/** POST /api/auth/sign-in. POST /api/auth/sign-out takes no body. */
export const SignInRequestSchema = z.object({ password: z.string().min(1).max(200) });
export type SignInRequest = z.infer<typeof SignInRequestSchema>;

/** POST /api/auth/password. Signs out every other session. */
export const ChangePasswordRequestSchema = z.object({
	currentPassword: z.string().min(1).max(200),
	newPassword: NewPasswordSchema,
	/** Also removes every access token and connected app, for when someone else may have had access. */
	disconnectAgents: z.boolean().default(false),
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

/** GET /api/auth/sessions, DELETE /api/auth/sessions/:id */
export const SignedInSessionSchema = z.object({
	id: IdSchema,
	/** Browser and system, such as `Chrome on Linux`. */
	device: z.string(),
	createdAt: timestamp,
	lastUsedAt: timestamp,
	current: z.boolean(),
});
export type SignedInSession = z.infer<typeof SignedInSessionSchema>;
export const SessionListResponseSchema = z.object({ sessions: z.array(SignedInSessionSchema) });

export const AccessScopes = ['read', 'write'] as const;
export type AccessScope = (typeof AccessScopes)[number];

/** GET /api/tokens, DELETE /api/tokens/:id */
export const AccessTokenSchema = z.object({
	id: IdSchema,
	name: z.string(),
	scope: z.enum(AccessScopes),
	/** The last few characters, to tell tokens apart. */
	hint: z.string(),
	createdAt: timestamp,
	lastUsedAt: timestamp.nullable(),
});
export type AccessToken = z.infer<typeof AccessTokenSchema>;
export const AccessTokenListResponseSchema = z.object({ tokens: z.array(AccessTokenSchema) });

/** POST /api/tokens */
export const CreateAccessTokenRequestSchema = z.object({
	name: z.string().trim().min(1, 'Give the token a name').max(100),
	scope: z.enum(AccessScopes),
});
export type CreateAccessTokenRequest = z.infer<typeof CreateAccessTokenRequestSchema>;
export const CreateAccessTokenResponseSchema = z.object({
	token: AccessTokenSchema,
	/** Shown once and never stored. */
	secret: z.string(),
});
export type CreateAccessTokenResponse = z.infer<typeof CreateAccessTokenResponseSchema>;

/** Apps that signed in through OAuth. GET /api/connections, DELETE /api/connections/:id */
export const ConnectionSchema = z.object({
	id: IdSchema,
	appName: z.string(),
	scope: z.enum(AccessScopes),
	createdAt: timestamp,
	lastUsedAt: timestamp.nullable(),
});
export type Connection = z.infer<typeof ConnectionSchema>;
export const ConnectionListResponseSchema = z.object({ connections: z.array(ConnectionSchema) });

/**
 * GET /api/oauth/requests/:id, for the approval page at /connect/:id.
 * POST /api/oauth/requests/:id answers it and returns where to send the browser.
 */
export const ConnectionRequestSchema = z.object({
	id: IdSchema,
	appName: z.string(),
	/** Host the app will be sent back to, so an unexpected one can be spotted. */
	returnsTo: z.string(),
	requestedScope: z.enum(AccessScopes),
});
export type ConnectionRequest = z.infer<typeof ConnectionRequestSchema>;
export const AnswerConnectionRequestSchema = z.discriminatedUnion('decision', [
	z.object({ decision: z.literal('allow'), scope: z.enum(AccessScopes) }),
	z.object({ decision: z.literal('deny') }),
]);
export type AnswerConnectionRequest = z.infer<typeof AnswerConnectionRequestSchema>;
export const AnswerConnectionResponseSchema = z.object({ redirectTo: z.string() });
export type AnswerConnectionResponse = z.infer<typeof AnswerConnectionResponseSchema>;
