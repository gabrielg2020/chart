import { and, eq, gt, lte, ne } from 'drizzle-orm';
import type { ChartDatabase } from '../../database/index.ts';
import { DevicesTable } from '../../database/schema.ts';
import type { Clock } from './limits.ts';
import { createId, createSecret, hashSecret } from './secrets.ts';

/** From the last time the password was entered. Browsers keep no cookie for longer than this. */
export const DeviceLifeInMs = 400 * 24 * 60 * 60 * 1_000;

export interface RememberedDevice {
	id: string;
	/** For the cookie. Only its hash is stored. */
	secret: string;
}

/**
 * Browsers that have entered the right password before. Being one lets nobody in. It only means that
 * wrong passwords from strangers cannot keep this browser from trying.
 */
export class DeviceService {
	constructor(
		private readonly db: ChartDatabase,
		private readonly clock: Clock,
	) {}

	find(secret: string): string | null {
		const device = this.db
			.select({ id: DevicesTable.id })
			.from(DevicesTable)
			.where(
				and(
					eq(DevicesTable.tokenHash, hashSecret(secret)),
					gt(DevicesTable.expiresAt, this.clock().toISOString()),
				),
			)
			.get();
		return device?.id ?? null;
	}

	/** Gives a known device a new secret each time, so a copied cookie stops working. */
	remember(knownId: string | null): RememberedDevice {
		const now = this.clock();
		const secret = createSecret();
		const id = knownId ?? createId();
		const renewed = {
			tokenHash: hashSecret(secret),
			expiresAt: new Date(now.getTime() + DeviceLifeInMs).toISOString(),
		};
		this.db
			.insert(DevicesTable)
			.values({ id, ...renewed, createdAt: now.toISOString() })
			.onConflictDoUpdate({ target: DevicesTable.id, set: renewed })
			.run();
		return { id, secret };
	}

	/** Also ends the sessions on it. */
	forget(id: string): void {
		this.db.delete(DevicesTable).where(eq(DevicesTable.id, id)).run();
	}

	forgetAll(options: { except?: string } = {}): void {
		this.db
			.delete(DevicesTable)
			.where(options.except === undefined ? undefined : ne(DevicesTable.id, options.except))
			.run();
	}

	removeExpired(): void {
		this.db
			.delete(DevicesTable)
			.where(lte(DevicesTable.expiresAt, this.clock().toISOString()))
			.run();
	}
}
