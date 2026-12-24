import type {
	AccessToken,
	CreateAccessTokenRequest,
	CreateAccessTokenResponse,
} from '@chart/contract';
import { desc, eq } from 'drizzle-orm';
import type { ChartDatabase } from '../../database/index.ts';
import { AccessTokensTable } from '../../database/schema.ts';
import { NotFoundError } from '../../utils/errors.ts';
import type { Clock } from './limits.ts';
import { cleanName } from './names.ts';
import { createId, createSecret, hashSecret } from './secrets.ts';
import type { BearerAccess } from './types.ts';

export const AgentTokenPrefix = 'cht_';

const hintLength = 4;
const minuteInMs = 60_000;
const hourInSeconds = 3_600;

type AgentTokenRow = typeof AccessTokensTable.$inferSelect;

/** Tokens the owner makes by hand for agents that cannot sign in through a browser. */
export class AgentTokenService {
	constructor(
		private readonly db: ChartDatabase,
		private readonly clock: Clock,
	) {}

	create({ name, scope }: CreateAccessTokenRequest): CreateAccessTokenResponse {
		const secret = createSecret(AgentTokenPrefix);
		const row: AgentTokenRow = {
			id: createId(),
			name: cleanName(name, 'Unnamed token'),
			scope,
			tokenHash: hashSecret(secret),
			hint: secret.slice(-hintLength),
			createdAt: this.clock().toISOString(),
			lastUsedAt: null,
		};
		this.db.insert(AccessTokensTable).values(row).run();
		return { token: toAccessToken(row), secret };
	}

	list(): AccessToken[] {
		return this.db
			.select()
			.from(AccessTokensTable)
			.orderBy(desc(AccessTokensTable.createdAt))
			.all()
			.map(toAccessToken);
	}

	remove(id: string): void {
		const { changes } = this.db.delete(AccessTokensTable).where(eq(AccessTokensTable.id, id)).run();
		if (changes === 0) {
			throw new NotFoundError(`No access token ${id}`, 'That token has already been removed.');
		}
	}

	removeAll(): void {
		this.db.delete(AccessTokensTable).run();
	}

	verify(secret: string): BearerAccess | null {
		const row = this.db
			.select()
			.from(AccessTokensTable)
			.where(eq(AccessTokensTable.tokenHash, hashSecret(secret)))
			.get();
		if (!row) return null;
		const now = this.clock();
		if (row.lastUsedAt === null || now.getTime() - Date.parse(row.lastUsedAt) >= minuteInMs) {
			this.db
				.update(AccessTokensTable)
				.set({ lastUsedAt: now.toISOString() })
				.where(eq(AccessTokensTable.id, row.id))
				.run();
		}
		return {
			actor: { kind: 'agent', name: row.name },
			scope: row.scope,
			// These last until removed, but the MCP library refuses a token that names no end.
			expiresAt: Math.floor(now.getTime() / 1_000) + hourInSeconds,
			clientId: `token:${row.id}`,
		};
	}
}

function toAccessToken(row: AgentTokenRow): AccessToken {
	return {
		id: row.id,
		name: row.name,
		scope: row.scope,
		hint: row.hint,
		createdAt: row.createdAt,
		lastUsedAt: row.lastUsedAt,
	};
}
