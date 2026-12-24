import type {
	AccessScope,
	AnswerConnectionRequest,
	Connection,
	ConnectionRequest,
} from '@chart/contract';
import type { OAuthMetadata, OAuthProtectedResourceMetadata } from '@modelcontextprotocol/server';
import { and, asc, count, desc, eq, inArray, isNotNull, lte, ne, notExists } from 'drizzle-orm';
import type { ChartDatabase } from '../../database/index.ts';
import {
	OauthClientsTable,
	OauthCodesTable,
	OauthGrantsTable,
	OauthRequestsTable,
	OauthTokensTable,
} from '../../database/schema.ts';
import { InvalidRequestError, NotFoundError } from '../../utils/errors.ts';
import type { OauthClient, OauthClientService } from './clients.ts';
import { type Clock, WindowLimit } from './limits.ts';
import { OauthError, type OauthErrorCode } from './oauthError.ts';
import { matchesRedirect, withAnswer } from './redirects.ts';
import { createId, createSecret, hashSecret, isSameSecret } from './secrets.ts';
import type { BearerAccess } from './types.ts';

export const OauthAccessTokenPrefix = 'cha_';
const refreshTokenPrefix = 'chr_';
const codePrefix = 'chc_';

const secondInMs = 1_000;
const minuteInMs = 60 * secondInMs;
const dayInMs = 24 * 60 * minuteInMs;

const requestLifeInMs = 10 * minuteInMs;
const codeLifeInMs = minuteInMs;
const usedCodeLifeInMs = dayInMs;
const accessLifeInSeconds = 3_600;
const refreshLifeInMs = 60 * dayInMs;
/** Long enough for an app to ask again when the answer to its first refresh was lost. */
const refreshRetryInMs = 30 * secondInMs;

const requestsPerVisitor = 30;
const waitingRequestLimit = 500;
const longestState = 4_096;

const challengePattern = /^[A-Za-z0-9_-]{43}$/;
const verifierPattern = /^[A-Za-z0-9._~-]{43,128}$/;

export interface TokenResponse {
	access_token: string;
	token_type: 'Bearer';
	expires_in: number;
	refresh_token: string;
	scope: string;
}

type GrantRow = typeof OauthGrantsTable.$inferSelect;
type TokenRow = typeof OauthTokensTable.$inferSelect;

interface OauthServiceOptions {
	db: ChartDatabase;
	clock: Clock;
	clients: OauthClientService;
	/** The origin browsers use, with no slash at the end. */
	publicUrl: string;
}

/** The OAuth 2.1 authorisation server that lets apps such as Claude reach `/mcp`. */
export class OauthService {
	readonly issuer: string;
	/** What every token is for. */
	readonly resource: string;
	/** Named in the `WWW-Authenticate` header of a 401 from `/mcp`. */
	readonly resourceMetadataUrl: string;

	private readonly db: ChartDatabase;
	private readonly clock: Clock;
	private readonly clients: OauthClientService;
	private readonly requestLimit: WindowLimit;

	constructor({ db, clock, clients, publicUrl }: OauthServiceOptions) {
		this.db = db;
		this.clock = clock;
		this.clients = clients;
		this.issuer = publicUrl;
		this.resource = `${publicUrl}/mcp`;
		this.resourceMetadataUrl = `${publicUrl}/.well-known/oauth-protected-resource/mcp`;
		this.requestLimit = new WindowLimit({
			clock,
			limit: requestsPerVisitor,
			windowInMs: requestLifeInMs,
		});
	}

	/** RFC 8414. */
	serverMetadata(): OAuthMetadata {
		return {
			issuer: this.issuer,
			authorization_endpoint: `${this.issuer}/oauth/authorize`,
			token_endpoint: `${this.issuer}/oauth/token`,
			registration_endpoint: `${this.issuer}/oauth/register`,
			revocation_endpoint: `${this.issuer}/oauth/revoke`,
			response_types_supported: ['code'],
			response_modes_supported: ['query'],
			grant_types_supported: ['authorization_code', 'refresh_token'],
			token_endpoint_auth_methods_supported: ['none'],
			revocation_endpoint_auth_methods_supported: ['none'],
			code_challenge_methods_supported: ['S256'],
			scopes_supported: ['read', 'write'],
			client_id_metadata_document_supported: true,
			authorization_response_iss_parameter_supported: true,
		};
	}

	/** RFC 9728. */
	resourceMetadata(): OAuthProtectedResourceMetadata {
		return {
			resource: this.resource,
			authorization_servers: [this.issuer],
			scopes_supported: ['read', 'write'],
			bearer_methods_supported: ['header'],
			resource_name: 'Chart',
		};
	}

	/**
	 * Checks a request to connect and says where to send the browser next. Throws only while there is
	 * no address known to belong to the app, so that this can never send anyone somewhere unexpected.
	 * `visitor` is who to count the request against.
	 */
	async authorise(query: URLSearchParams, visitor: string): Promise<string> {
		this.requestLimit.take(visitor);
		const client = await this.clients.find(need(query, 'client_id'));
		const redirectUri = need(query, 'redirect_uri');
		if (!client.redirectUris.some((registered) => matchesRedirect(registered, redirectUri))) {
			throw new OauthError(
				'invalid_request',
				'The app asked to be sent to an address it has not registered.',
			);
		}
		try {
			return this.openRequest(client, redirectUri, query);
		} catch (error) {
			// Anyone can register an app, and a link here must not bounce people to a stranger's site.
			if (!(error instanceof OauthError) || !client.isTrusted) throw error;
			return this.refusal(redirectUri, query.get('state'), error.oauthCode, error.userMessage);
		}
	}

	getRequest(id: string): ConnectionRequest {
		const request = this.findRequest(id);
		return {
			id: request.id,
			appName: request.appName,
			returnsTo: new URL(request.redirectUri).host,
			requestedScope: request.scope,
		};
	}

	/** Records the owner's answer and returns the address that tells the app. */
	answerRequest(id: string, answer: AnswerConnectionRequest): string {
		const request = this.findRequest(id);
		if (answer.decision === 'allow' && answer.scope === 'write' && request.scope === 'read') {
			throw new InvalidRequestError(
				'Scope is wider than the app asked for',
				'This app only asked to read.',
			);
		}
		if (answer.decision === 'deny') {
			this.db.delete(OauthRequestsTable).where(eq(OauthRequestsTable.id, id)).run();
			const { redirectUri, state } = request;
			return this.refusal(redirectUri, state, 'access_denied', 'The owner said no.');
		}
		const code = createSecret(codePrefix);
		const now = this.clock();
		this.db.transaction((tx) => {
			tx.delete(OauthRequestsTable).where(eq(OauthRequestsTable.id, id)).run();
			tx.insert(OauthCodesTable)
				.values({
					codeHash: hashSecret(code),
					clientId: request.clientId,
					redirectUri: request.redirectUri,
					codeChallenge: request.codeChallenge,
					scope: answer.scope,
					resource: this.resource,
					createdAt: now.toISOString(),
					expiresAt: later(now, codeLifeInMs),
				})
				.run();
		});
		return withAnswer(request.redirectUri, { code, state: request.state, iss: this.issuer });
	}

	/** The token endpoint. */
	grantTokens(form: URLSearchParams): TokenResponse {
		const grantType = need(form, 'grant_type');
		const clientId = need(form, 'client_id', 'invalid_client');
		this.checkResource(form);
		if (grantType === 'authorization_code') return this.swapCode(clientId, form);
		if (grantType === 'refresh_token') return this.refresh(clientId, form);
		throw new OauthError('unsupported_grant_type', 'Use authorization_code or refresh_token.');
	}

	/** RFC 7009. Says nothing about a token it does not know. */
	revoke(form: URLSearchParams): void {
		const clientId = need(form, 'client_id', 'invalid_client');
		const found = this.findToken(need(form, 'token'));
		if (!found || found.grant.clientId !== clientId) return;
		if (found.token.kind === 'refresh') {
			this.endGrant(found.grant.id);
		} else {
			this.db.delete(OauthTokensTable).where(eq(OauthTokensTable.id, found.token.id)).run();
		}
	}

	listConnections(): Connection[] {
		return this.db
			.select({
				id: OauthGrantsTable.id,
				appName: OauthClientsTable.name,
				scope: OauthGrantsTable.scope,
				createdAt: OauthGrantsTable.createdAt,
				lastUsedAt: OauthGrantsTable.lastUsedAt,
			})
			.from(OauthGrantsTable)
			.innerJoin(OauthClientsTable, eq(OauthClientsTable.id, OauthGrantsTable.clientId))
			.orderBy(desc(OauthGrantsTable.createdAt))
			.all();
	}

	removeConnection(id: string): void {
		if (!this.endGrant(id)) {
			throw new NotFoundError(`No connection ${id}`, 'That app is already disconnected.');
		}
	}

	/** Includes a code the owner has allowed but that the app has not swapped yet. */
	removeAllConnections(): void {
		this.db.delete(OauthCodesTable).run();
		this.db.delete(OauthGrantsTable).run();
	}

	verify(secret: string): BearerAccess | null {
		const found = this.findToken(secret);
		if (found?.token.kind !== 'access' || found.grant.resource !== this.resource) return null;
		const now = this.clock();
		if (this.hasExpired(found.token)) return null;
		const { lastUsedAt } = found.grant;
		if (lastUsedAt === null || now.getTime() - Date.parse(lastUsedAt) >= minuteInMs) {
			this.db
				.update(OauthGrantsTable)
				.set({ lastUsedAt: now.toISOString() })
				.where(eq(OauthGrantsTable.id, found.grant.id))
				.run();
		}
		return {
			actor: { kind: 'agent', name: found.appName },
			scope: found.token.scope,
			expiresAt: Math.floor(Date.parse(found.token.expiresAt) / secondInMs),
			clientId: found.grant.clientId,
		};
	}

	removeExpired(): void {
		const now = this.clock();
		const usableRefreshTokens = this.db
			.select()
			.from(OauthTokensTable)
			.where(
				and(
					eq(OauthTokensTable.grantId, OauthGrantsTable.id),
					eq(OauthTokensTable.kind, 'refresh'),
				),
			);
		this.db.transaction((tx) => {
			tx.delete(OauthRequestsTable)
				.where(lte(OauthRequestsTable.expiresAt, now.toISOString()))
				.run();
			tx.delete(OauthCodesTable)
				.where(lte(OauthCodesTable.expiresAt, later(now, -usedCodeLifeInMs)))
				.run();
			tx.delete(OauthTokensTable).where(lte(OauthTokensTable.expiresAt, now.toISOString())).run();
			tx.delete(OauthGrantsTable).where(notExists(usableRefreshTokens)).run();
		});
		this.requestLimit.forgetOld();
	}

	private openRequest(client: OauthClient, redirectUri: string, query: URLSearchParams): string {
		const state = optional(query, 'state') ?? null;
		if (state !== null && state.length > longestState) {
			throw new OauthError('invalid_request', 'The state is too long.');
		}
		if (need(query, 'response_type') !== 'code') {
			throw new OauthError('unsupported_response_type', 'Only response_type=code is supported.');
		}
		if ((optional(query, 'response_mode') ?? 'query') !== 'query') {
			throw new OauthError('invalid_request', 'Only response_mode=query is supported.');
		}
		const codeChallenge = need(query, 'code_challenge');
		if (optional(query, 'code_challenge_method') !== 'S256') {
			throw new OauthError('invalid_request', 'Use code_challenge_method=S256.');
		}
		if (!challengePattern.test(codeChallenge)) {
			throw new OauthError('invalid_request', 'The code_challenge is not a SHA-256 hash.');
		}
		this.checkResource(query);
		const scope = readScope(optional(query, 'scope'));

		this.makeRoomForRequest();
		const now = this.clock();
		const id = createSecret();
		this.db
			.insert(OauthRequestsTable)
			.values({
				id,
				clientId: client.id,
				redirectUri,
				state,
				codeChallenge,
				scope,
				resource: this.resource,
				createdAt: now.toISOString(),
				expiresAt: later(now, requestLifeInMs),
			})
			.run();
		return `${this.issuer}/connect/${id}`;
	}

	/** The oldest gives way, so that strangers filling the table cannot keep a new one out. */
	private makeRoomForRequest(): void {
		const total = this.db.select({ total: count() }).from(OauthRequestsTable).get()?.total ?? 0;
		if (total < waitingRequestLimit) return;
		const oldest = this.db
			.select({ id: OauthRequestsTable.id })
			.from(OauthRequestsTable)
			.orderBy(asc(OauthRequestsTable.createdAt))
			.limit(total - waitingRequestLimit + 1);
		this.db.delete(OauthRequestsTable).where(inArray(OauthRequestsTable.id, oldest)).run();
	}

	private swapCode(clientId: string, form: URLSearchParams): TokenResponse {
		const codeHash = hashSecret(need(form, 'code'));
		const redirectUri = need(form, 'redirect_uri');
		const verifier = need(form, 'code_verifier');
		const now = this.clock();

		// Failures are returned rather than thrown, because throwing would undo what they record.
		const tokens = this.db.transaction((tx): TokenResponse | null => {
			const code = tx
				.select()
				.from(OauthCodesTable)
				.where(eq(OauthCodesTable.codeHash, codeHash))
				.get();
			if (!code) return null;
			if (code.usedAt !== null) {
				if (code.grantId !== null) this.endGrant(code.grantId);
				return null;
			}
			const isValid =
				code.expiresAt > now.toISOString() &&
				code.clientId === clientId &&
				code.redirectUri === redirectUri &&
				code.resource === this.resource &&
				verifierPattern.test(verifier) &&
				isSameSecret(hashSecret(verifier), code.codeChallenge);
			const grantId = isValid ? this.startGrant(code.clientId, code.scope) : null;
			tx.update(OauthCodesTable)
				.set({ usedAt: now.toISOString(), grantId })
				.where(eq(OauthCodesTable.codeHash, codeHash))
				.run();
			return grantId === null
				? null
				: this.issueTokens({ grantId, scope: code.scope, accessScope: code.scope, parentId: null });
		});
		if (!tokens) {
			throw new OauthError('invalid_grant', 'The code is wrong, used or expired. Connect again.');
		}
		return tokens;
	}

	private refresh(clientId: string, form: URLSearchParams): TokenResponse {
		const secret = need(form, 'refresh_token');
		const wanted = optional(form, 'scope');

		const tokens = this.db.transaction((): TokenResponse | null => {
			const found = this.findToken(secret);
			if (found?.token.kind !== 'refresh' || found.grant.clientId !== clientId) return null;
			const { token, grant } = found;
			if (grant.resource !== this.resource || this.hasExpired(token)) return null;
			if (this.isReused(token)) {
				this.endGrant(grant.id);
				return null;
			}
			const accessScope = wanted === undefined ? grant.scope : readScope(wanted);
			if (accessScope === 'write' && grant.scope === 'read') {
				throw new OauthError('invalid_scope', 'This connection may only read.');
			}
			if (token.replacedAt === null) {
				this.db
					.update(OauthTokensTable)
					.set({ replacedAt: this.clock().toISOString() })
					.where(eq(OauthTokensTable.id, token.id))
					.run();
				this.markClientUsed(clientId);
			}
			return this.issueTokens({
				grantId: grant.id,
				scope: grant.scope,
				accessScope,
				parentId: token.id,
			});
		});
		if (!tokens) {
			throw new OauthError('invalid_grant', 'This connection has ended. Connect again.');
		}
		return tokens;
	}

	/**
	 * A refresh token is good for one swap. It may be sent again for a few seconds, in case the answer
	 * was lost, which leaves two successors. Once either one is used the other counts as reused, so a
	 * thief and the app can never both carry on.
	 */
	private isReused(token: TokenRow): boolean {
		if (token.parentId !== null && this.hasUsedChild(token.parentId, token.id)) return true;
		if (token.replacedAt === null) return false;
		const age = this.clock().getTime() - Date.parse(token.replacedAt);
		return age > refreshRetryInMs || this.hasUsedChild(token.id);
	}

	private hasUsedChild(parentId: string, except = ''): boolean {
		const child = this.db
			.select({ id: OauthTokensTable.id })
			.from(OauthTokensTable)
			.where(
				and(
					eq(OauthTokensTable.parentId, parentId),
					eq(OauthTokensTable.kind, 'refresh'),
					ne(OauthTokensTable.id, except),
					isNotNull(OauthTokensTable.replacedAt),
				),
			)
			.get();
		return child !== undefined;
	}

	private startGrant(clientId: string, scope: AccessScope): string {
		const id = createId();
		this.db
			.insert(OauthGrantsTable)
			.values({
				id,
				clientId,
				scope,
				resource: this.resource,
				createdAt: this.clock().toISOString(),
			})
			.run();
		this.markClientUsed(clientId);
		return id;
	}

	private markClientUsed(id: string): void {
		this.db
			.update(OauthClientsTable)
			.set({ lastUsedAt: this.clock().toISOString() })
			.where(eq(OauthClientsTable.id, id))
			.run();
	}

	/** Takes its codes and tokens with it, so the app is cut off at once. */
	private endGrant(id: string): boolean {
		return this.db.delete(OauthGrantsTable).where(eq(OauthGrantsTable.id, id)).run().changes > 0;
	}

	private issueTokens(options: {
		grantId: string;
		scope: AccessScope;
		accessScope: AccessScope;
		parentId: string | null;
	}): TokenResponse {
		const now = this.clock();
		const accessToken = createSecret(OauthAccessTokenPrefix);
		const refreshToken = createSecret(refreshTokenPrefix);
		const shared = {
			grantId: options.grantId,
			parentId: options.parentId,
			createdAt: now.toISOString(),
		};
		this.db
			.insert(OauthTokensTable)
			.values([
				{
					...shared,
					id: createId(),
					kind: 'access',
					scope: options.accessScope,
					tokenHash: hashSecret(accessToken),
					expiresAt: later(now, accessLifeInSeconds * secondInMs),
				},
				{
					...shared,
					id: createId(),
					kind: 'refresh',
					scope: options.scope,
					tokenHash: hashSecret(refreshToken),
					expiresAt: later(now, refreshLifeInMs),
				},
			])
			.run();
		return {
			access_token: accessToken,
			token_type: 'Bearer',
			expires_in: accessLifeInSeconds,
			refresh_token: refreshToken,
			scope: options.accessScope === 'write' ? 'read write' : 'read',
		};
	}

	private findToken(
		secret: string,
	): { token: TokenRow; grant: GrantRow; appName: string } | undefined {
		return this.db
			.select({
				token: OauthTokensTable,
				grant: OauthGrantsTable,
				appName: OauthClientsTable.name,
			})
			.from(OauthTokensTable)
			.innerJoin(OauthGrantsTable, eq(OauthGrantsTable.id, OauthTokensTable.grantId))
			.innerJoin(OauthClientsTable, eq(OauthClientsTable.id, OauthGrantsTable.clientId))
			.where(eq(OauthTokensTable.tokenHash, hashSecret(secret)))
			.get();
	}

	private findRequest(id: string) {
		const request = this.db
			.select({
				id: OauthRequestsTable.id,
				clientId: OauthRequestsTable.clientId,
				appName: OauthClientsTable.name,
				redirectUri: OauthRequestsTable.redirectUri,
				state: OauthRequestsTable.state,
				codeChallenge: OauthRequestsTable.codeChallenge,
				scope: OauthRequestsTable.scope,
				expiresAt: OauthRequestsTable.expiresAt,
			})
			.from(OauthRequestsTable)
			.innerJoin(OauthClientsTable, eq(OauthClientsTable.id, OauthRequestsTable.clientId))
			.where(eq(OauthRequestsTable.id, id))
			.get();
		if (!request || this.hasExpired(request)) {
			throw new NotFoundError(
				'No such connection request',
				'This request has expired or was already answered. Start again from the app.',
			);
		}
		return request;
	}

	private hasExpired({ expiresAt }: { expiresAt: string }): boolean {
		return expiresAt <= this.clock().toISOString();
	}

	private refusal(
		redirectUri: string,
		state: string | null,
		code: OauthErrorCode,
		description: string,
	): string {
		return withAnswer(redirectUri, {
			error: code,
			error_description: description,
			state,
			iss: this.issuer,
		});
	}

	/** RFC 8707. There is one thing here to ask for, so leaving it out is not a mistake. */
	private checkResource(parameters: URLSearchParams): void {
		for (const resource of parameters.getAll('resource')) {
			if (resource !== this.resource && resource !== `${this.resource}/`) {
				throw new OauthError('invalid_target', `The only resource here is ${this.resource}`);
			}
		}
	}
}

function later(from: Date, byInMs: number): string {
	return new Date(from.getTime() + byInMs).toISOString();
}

/** A repeated parameter is refused, because two readers could each pick a different one. */
function optional(parameters: URLSearchParams, name: string): string | undefined {
	const values = parameters.getAll(name);
	if (values.length > 1) throw new OauthError('invalid_request', `Send ${name} once.`);
	return values[0] || undefined;
}

function need(
	parameters: URLSearchParams,
	name: string,
	code: OauthErrorCode = 'invalid_request',
): string {
	const value = optional(parameters, name);
	if (value === undefined) throw new OauthError(code, `Send ${name}.`);
	return value;
}

/** Asking for nothing in particular asks for everything, and the owner can still allow less. */
function readScope(text = 'read write'): AccessScope {
	const names = text.split(' ').filter(Boolean);
	// Some apps always add this to get a refresh token, which everyone gets here.
	const known = names.filter((name) => name !== 'offline_access');
	if (known.some((name) => name !== 'read' && name !== 'write')) {
		throw new OauthError('invalid_scope', 'Ask for read, write or both.');
	}
	return known.includes('write') || known.length === 0 ? 'write' : 'read';
}
