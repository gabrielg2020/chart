import type { SignedInSession } from '@chart/contract';
import { and, desc, eq, gt, lte, ne } from 'drizzle-orm';
import type { ChartDatabase } from '../../database/index.ts';
import { SessionsTable } from '../../database/schema.ts';
import { NotFoundError } from '../../utils/errors.ts';
import { deviceName } from './deviceName.ts';
import type { Clock } from './limits.ts';
import { createId, createSecret, hashSecret } from './secrets.ts';

const minuteInMs = 60_000;
const dayInMs = 24 * 60 * minuteInMs;
const idleLimitInMs = 30 * dayInMs;
const longestUserAgent = 400;

export const LongestSessionInMs = 180 * dayInMs;

export interface NewSession {
	/** For the cookie. Only its hash is stored. */
	secret: string;
	id: string;
}

export class SessionService {
	constructor(
		private readonly db: ChartDatabase,
		private readonly clock: Clock,
	) {}

	start(userAgent: string, deviceId: string | null = null): NewSession {
		const now = this.clock();
		const secret = createSecret();
		const id = createId();
		this.db
			.insert(SessionsTable)
			.values({
				id,
				tokenHash: hashSecret(secret),
				deviceId,
				userAgent: userAgent.slice(0, longestUserAgent),
				createdAt: now.toISOString(),
				lastUsedAt: now.toISOString(),
				expiresAt: expiryFrom(now, now),
			})
			.run();
		return { secret, id };
	}

	/** The id of the session a cookie belongs to, which also keeps it going. */
	use(secret: string): string | null {
		const now = this.clock();
		const session = this.db
			.select()
			.from(SessionsTable)
			.where(
				and(
					eq(SessionsTable.tokenHash, hashSecret(secret)),
					gt(SessionsTable.expiresAt, now.toISOString()),
				),
			)
			.get();
		if (!session) return null;
		if (now.getTime() - Date.parse(session.lastUsedAt) >= minuteInMs) {
			this.db
				.update(SessionsTable)
				.set({
					lastUsedAt: now.toISOString(),
					expiresAt: expiryFrom(now, new Date(session.createdAt)),
				})
				.where(eq(SessionsTable.id, session.id))
				.run();
		}
		return session.id;
	}

	/** For a connection that stays open, which should close once its session has ended. */
	isLive(id: string): boolean {
		return this.live().some((session) => session.id === id);
	}

	list(currentId: string): SignedInSession[] {
		return this.live().map((session) => ({
			id: session.id,
			device: deviceName(session.userAgent),
			createdAt: session.createdAt,
			lastUsedAt: session.lastUsedAt,
			current: session.id === currentId,
		}));
	}

	deviceOf(id: string): string | null {
		return this.live().find((session) => session.id === id)?.deviceId ?? null;
	}

	moveTo(deviceId: string, id: string): void {
		this.db.update(SessionsTable).set({ deviceId }).where(eq(SessionsTable.id, id)).run();
	}

	end(id: string): void {
		const { changes } = this.db.delete(SessionsTable).where(eq(SessionsTable.id, id)).run();
		if (changes === 0) {
			throw new NotFoundError(`No session ${id}`, 'That browser is already signed out.');
		}
	}

	endBySecret(secret: string): void {
		this.db
			.delete(SessionsTable)
			.where(eq(SessionsTable.tokenHash, hashSecret(secret)))
			.run();
	}

	endAll(options: { except?: string } = {}): void {
		this.db
			.delete(SessionsTable)
			.where(options.except === undefined ? undefined : ne(SessionsTable.id, options.except))
			.run();
	}

	removeExpired(): void {
		this.db
			.delete(SessionsTable)
			.where(lte(SessionsTable.expiresAt, this.clock().toISOString()))
			.run();
	}

	private live(): (typeof SessionsTable.$inferSelect)[] {
		return this.db
			.select()
			.from(SessionsTable)
			.where(gt(SessionsTable.expiresAt, this.clock().toISOString()))
			.orderBy(desc(SessionsTable.lastUsedAt))
			.all();
	}
}

function expiryFrom(lastUsedAt: Date, createdAt: Date): string {
	const idle = lastUsedAt.getTime() + idleLimitInMs;
	const longest = createdAt.getTime() + LongestSessionInMs;
	return new Date(Math.min(idle, longest)).toISOString();
}
