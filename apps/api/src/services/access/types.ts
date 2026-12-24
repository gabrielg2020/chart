import type { AccessScope, Actor } from '@chart/contract';

/** Who a bearer token speaks for, and what it may do. */
export interface BearerAccess {
	actor: Actor;
	/** `write` includes reading. */
	scope: AccessScope;
	/** In seconds since 1970. */
	expiresAt: number;
	clientId: string;
}
