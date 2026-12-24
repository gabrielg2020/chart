import {
	and,
	asc,
	count,
	eq,
	exists,
	gt,
	inArray,
	isNull,
	lt,
	lte,
	not,
	notExists,
	notInArray,
	or,
	type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import type { ChartDatabase } from '../../database/index.ts';
import { OauthClientsTable, OauthGrantsTable, OauthRequestsTable } from '../../database/schema.ts';
import { type Clock, WindowLimit } from './limits.ts';
import { cleanName } from './names.ts';
import { OauthError } from './oauthError.ts';
import { isAllowedRedirect } from './redirects.ts';
import { createId } from './secrets.ts';

const secondInMs = 1_000;
const minuteInMs = 60 * secondInMs;
const hourInMs = 60 * minuteInMs;
const dayInMs = 24 * hourInMs;

const unusedClientLifeInMs = dayInMs;
const idleClientLifeInMs = 365 * dayInMs;

/**
 * The apps that may describe themselves with a web address: Claude on the web, desktop and phone, and
 * Claude Code. Anthropic publishes these at https://claude.com/docs/connectors/building. Nothing else
 * is fetched, so a stranger can neither aim our requests nor use them up.
 */
const describedClientIds = [
	'https://claude.ai/oauth/mcp-oauth-client-metadata',
	'https://claude.ai/oauth/claude-code-client-metadata',
];
const descriptionTimeoutInMs = 5 * secondInMs;
const descriptionSizeLimit = 64 * 1_024;
const descriptionDefaultLifeInMs = hourInMs;
const descriptionShortestLifeInMs = 5 * minuteInMs;
const descriptionLongestLifeInMs = dayInMs;
/** Long enough that a failing address is not asked for every visitor. */
const failedDescriptionLifeInMs = 30 * secondInMs;

/** Apps that registered themselves and that the owner has not let in. */
export const WaitingClientLimit = 200;
export const RegistrationsPerHour = 20;

const RegistrationSchema = z.object({
	client_name: z.string().optional().catch(undefined),
	redirect_uris: z.array(z.string()).min(1).max(10),
});

const DescriptionSchema = z.object({
	client_id: z.string(),
	client_name: z.string(),
	redirect_uris: z.array(z.string()).max(50),
	token_endpoint_auth_method: z.literal('none').default('none'),
});

export interface OauthClient {
	id: string;
	name: string;
	redirectUris: string[];
	/** False for one that registered itself and that the owner has never let in. */
	isTrusted: boolean;
}

export interface RegisteredClient {
	client_id: string;
	client_id_issued_at: number;
	client_name: string;
	redirect_uris: string[];
	grant_types: string[];
	response_types: string[];
	token_endpoint_auth_method: 'none';
}

interface DescribedClient {
	/** Shared by everyone who asks while it is being fetched. Rejects when that failed. */
	client: Promise<OauthClient>;
	askAgainAt: number;
}

export class OauthClientService {
	private readonly described = new Map<string, DescribedClient>();
	private readonly registrations: WindowLimit;

	constructor(
		private readonly db: ChartDatabase,
		private readonly clock: Clock,
		private readonly fetchDescription: typeof fetch,
	) {
		this.registrations = new WindowLimit({
			clock,
			limit: RegistrationsPerHour,
			windowInMs: hourInMs,
		});
	}

	async find(id: string): Promise<OauthClient> {
		const client = describedClientIds.includes(id)
			? await this.findDescribed(id)
			: this.findRegistered(id);
		if (!client) {
			throw new OauthError('invalid_client', 'This app is not known here. Connect it again.');
		}
		return client;
	}

	/** Dynamic registration, for apps that cannot describe themselves with a web address. */
	register(request: unknown, address: string): RegisteredClient {
		const parsed = RegistrationSchema.safeParse(request);
		if (!parsed.success) {
			throw new OauthError('invalid_client_metadata', 'Send between 1 and 10 redirect_uris.');
		}
		const { client_name: name = '', redirect_uris: redirectUris } = parsed.data;
		if (!redirectUris.every(isAllowedRedirect)) {
			throw new OauthError(
				'invalid_redirect_uri',
				'Redirect addresses must use https, or http on localhost.',
			);
		}
		this.registrations.take(address);
		this.makeRoom();
		const now = this.clock();
		const client = { id: createId(), name: cleanName(name, 'Unnamed app'), redirectUris };
		this.db
			.insert(OauthClientsTable)
			.values({ ...client, createdAt: now.toISOString() })
			.run();
		return {
			client_id: client.id,
			client_id_issued_at: Math.floor(now.getTime() / secondInMs),
			client_name: client.name,
			redirect_uris: redirectUris,
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
			token_endpoint_auth_method: 'none',
		};
	}

	removeUnused(): void {
		const now = this.clock().getTime();
		const before = (life: number): string => new Date(now - life).toISOString();
		const grants = this.db
			.select({ id: OauthGrantsTable.id })
			.from(OauthGrantsTable)
			.where(eq(OauthGrantsTable.clientId, OauthClientsTable.id));
		this.db
			.delete(OauthClientsTable)
			.where(
				and(
					notExists(grants),
					not(this.isWaiting()),
					or(
						and(
							isNull(OauthClientsTable.lastUsedAt),
							lte(OauthClientsTable.createdAt, before(unusedClientLifeInMs)),
						),
						lt(OauthClientsTable.lastUsedAt, before(idleClientLifeInMs)),
					),
				),
			)
			.run();
		// A cached app may have just lost its row, and requests point at that row.
		this.described.clear();
		this.registrations.forgetOld();
	}

	private findRegistered(id: string): OauthClient | null {
		const row = this.db.select().from(OauthClientsTable).where(eq(OauthClientsTable.id, id)).get();
		return row ? { ...row, isTrusted: row.lastUsedAt !== null } : null;
	}

	private findDescribed(id: string): Promise<OauthClient> {
		const known = this.described.get(id);
		if (known && this.clock().getTime() < known.askAgainAt) return known.client;

		const keepFor = (lifeInMs: number): void => {
			asked.askAgainAt = this.clock().getTime() + lifeInMs;
		};
		const asked: DescribedClient = {
			askAgainAt: Number.POSITIVE_INFINITY,
			client: this.fetchClient(id).then(
				({ client, lifeInMs }) => {
					keepFor(lifeInMs);
					return client;
				},
				(error: unknown) => {
					keepFor(failedDescriptionLifeInMs);
					throw error;
				},
			),
		};
		this.described.set(id, asked);
		return asked.client;
	}

	private async fetchClient(id: string): Promise<{ client: OauthClient; lifeInMs: number }> {
		const { description, lifeInMs } = await this.fetchFrom(id);
		const redirectUris = description.redirect_uris.filter(isAllowedRedirect);
		if (description.client_id !== id || redirectUris.length === 0) {
			throw new OauthError('invalid_client', 'The app gave a description that does not match it.');
		}
		const name = cleanName(description.client_name, new URL(id).hostname);
		this.db
			.insert(OauthClientsTable)
			.values({ id, name, redirectUris, createdAt: this.clock().toISOString() })
			.onConflictDoUpdate({ target: OauthClientsTable.id, set: { name, redirectUris } })
			.run();
		return { client: { id, name, redirectUris, isTrusted: true }, lifeInMs };
	}

	private async fetchFrom(
		address: string,
	): Promise<{ description: z.infer<typeof DescriptionSchema>; lifeInMs: number }> {
		try {
			const response = await this.fetchDescription(address, {
				redirect: 'error',
				signal: AbortSignal.timeout(descriptionTimeoutInMs),
				headers: { accept: 'application/json' },
			});
			if (response.status !== 200) {
				await response.body?.cancel();
				throw new OauthError('invalid_client', `Answered with status ${response.status}`);
			}
			const description = DescriptionSchema.parse(JSON.parse(await readLimited(response)));
			return { description, lifeInMs: readLife(response.headers.get('cache-control')) };
		} catch (error) {
			throw new OauthError(
				'invalid_client',
				'Could not read the description of this app. Try again in a minute.',
				502,
				error,
			);
		}
	}

	/**
	 * Strangers can fill the table, so the oldest app that nobody has let in gives way. One waiting
	 * for the owner's answer goes last.
	 */
	private makeRoom(): void {
		const neverLetIn = and(
			isNull(OauthClientsTable.lastUsedAt),
			notInArray(OauthClientsTable.id, describedClientIds),
		);
		const total =
			this.db.select({ total: count() }).from(OauthClientsTable).where(neverLetIn).get()?.total ??
			0;
		if (total < WaitingClientLimit) return;
		const leastMissed = this.db
			.select({ id: OauthClientsTable.id })
			.from(OauthClientsTable)
			.where(neverLetIn)
			.orderBy(this.isWaiting(), asc(OauthClientsTable.createdAt))
			.limit(total - WaitingClientLimit + 1);
		this.db.delete(OauthClientsTable).where(inArray(OauthClientsTable.id, leastMissed)).run();
	}

	/** Whether the owner has a request from the app to answer. */
	private isWaiting(): SQL {
		const requests = this.db
			.select({ id: OauthRequestsTable.id })
			.from(OauthRequestsTable)
			.where(
				and(
					eq(OauthRequestsTable.clientId, OauthClientsTable.id),
					gt(OauthRequestsTable.expiresAt, this.clock().toISOString()),
				),
			);
		return exists(requests);
	}
}

async function readLimited(response: Response): Promise<string> {
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body ?? []) {
		size += chunk.byteLength;
		if (size > descriptionSizeLimit) {
			throw new OauthError('invalid_client', 'The description is too large');
		}
		chunks.push(chunk);
	}
	return Buffer.concat(chunks).toString('utf8');
}

function readLife(cacheControl: string | null): number {
	const seconds = /\bmax-age=(\d{1,9})\b/.exec(cacheControl ?? '')?.[1];
	const life = seconds ? Number(seconds) * secondInMs : descriptionDefaultLifeInMs;
	return Math.min(Math.max(life, descriptionShortestLifeInMs), descriptionLongestLifeInMs);
}
