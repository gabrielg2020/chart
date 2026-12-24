import type { ChangePasswordRequest } from '@chart/contract';
import { eq } from 'drizzle-orm';
import type { ChartDatabase } from '../../database/index.ts';
import { SettingsTable } from '../../database/schema.ts';
import { ForbiddenError, UnauthorisedError } from '../../utils/errors.ts';
import { AgentTokenPrefix, AgentTokenService } from './agentTokens.ts';
import { OauthClientService } from './clients.ts';
import { DeviceService } from './devices.ts';
import { type AttemptSource, type Clock, PasswordAttempts } from './limits.ts';
import { OauthAccessTokenPrefix, OauthService } from './oauth.ts';
import { DecoyHash, hashPassword, matchesPassword } from './passwordHash.ts';
import { SessionService } from './sessions.ts';
import type { BearerAccess } from './types.ts';

export { DeviceLifeInMs } from './devices.ts';
export { OauthError, type OauthErrorCode } from './oauthError.ts';
export { LongestSessionInMs } from './sessions.ts';
export type { BearerAccess } from './types.ts';

const passwordKey = 'password_hash';

export interface AccessServiceOptions {
	db: ChartDatabase;
	/** The origin browsers use, with no slash at the end. */
	publicUrl: string;
	clock?: Clock;
	/**
	 * Take the visitor's address from `CF-Connecting-IP`. Without it, everyone behind the tunnel
	 * shares one address, and so one count of wrong passwords.
	 */
	trustProxy?: boolean;
	/** Reads the descriptions apps publish about themselves. */
	fetch?: typeof fetch;
}

export interface SignInAttempt {
	password: string;
	/** Where the attempt came from, to count wrong passwords. */
	address: string;
	userAgent: string;
	/** The session cookie the browser already had, if any. */
	previousSecret: string | undefined;
	/** The cookie that says the owner has signed in on this browser before, if any. */
	deviceSecret: string | undefined;
}

/** What to put in the browser's cookies. */
export interface SignedIn {
	sessionSecret: string;
	deviceSecret: string;
}

/** Decides who may do what: the owner by password, agents by token, apps by OAuth. */
export class AccessService {
	readonly publicUrl: string;
	readonly trustProxy: boolean;
	readonly sessions: SessionService;
	readonly devices: DeviceService;
	readonly agentTokens: AgentTokenService;
	readonly clients: OauthClientService;
	readonly oauth: OauthService;

	private readonly db: ChartDatabase;
	private readonly clock: Clock;
	private readonly attempts: PasswordAttempts;
	private passwordQueue: Promise<unknown> = Promise.resolve();

	constructor(options: AccessServiceOptions) {
		const { db, publicUrl, clock = () => new Date(), trustProxy = false } = options;
		this.db = db;
		this.clock = clock;
		this.publicUrl = publicUrl;
		this.trustProxy = trustProxy;
		this.sessions = new SessionService(db, clock);
		this.devices = new DeviceService(db, clock);
		this.agentTokens = new AgentTokenService(db, clock);
		this.clients = new OauthClientService(db, clock, options.fetch ?? fetch);
		this.oauth = new OauthService({ db, clock, clients: this.clients, publicUrl });
		this.attempts = new PasswordAttempts(clock);
	}

	isPasswordSet(): boolean {
		return this.readPasswordHash() !== null;
	}

	/** For the command line only. Signs out every browser. */
	async setPassword(password: string, options: { disconnectAgents?: boolean } = {}): Promise<void> {
		const hash = await hashPassword(password);
		this.db.transaction(() => {
			this.storePasswordHash(hash);
			this.sessions.endAll();
			this.devices.forgetAll();
			if (options.disconnectAgents) this.disconnectAgents();
		});
	}

	async signIn(attempt: SignInAttempt): Promise<SignedIn> {
		const deviceId =
			attempt.deviceSecret === undefined ? null : this.devices.find(attempt.deviceSecret);
		const source: AttemptSource =
			deviceId === null
				? { key: `address ${attempt.address}`, isStranger: true }
				: { key: `device ${deviceId}`, isStranger: false };
		this.attempts.begin(source);
		if (!(await this.checkPassword(attempt.password))) {
			throw new UnauthorisedError(
				'Wrong password, or none is set',
				'That password is not right.',
				'WRONG_PASSWORD',
			);
		}
		this.attempts.succeed(source);
		// Always a new session, never the one the browser brought, which someone else may have put there.
		if (attempt.previousSecret !== undefined) this.sessions.endBySecret(attempt.previousSecret);
		const device = this.devices.remember(deviceId);
		const session = this.sessions.start(attempt.userAgent, device.id);
		return { sessionSecret: session.secret, deviceSecret: device.secret };
	}

	/**
	 * Leaves the current session signed in, ends the rest and forgets the browsers they were on.
	 * Returns a new secret for the device cookie, because the old one may have been copied too.
	 */
	async changePassword(request: ChangePasswordRequest, sessionId: string): Promise<string> {
		const source: AttemptSource = { key: `session ${sessionId}`, isStranger: false };
		this.attempts.begin(source);
		if (!(await this.checkPassword(request.currentPassword))) {
			throw new ForbiddenError(
				'Wrong current password',
				'Your current password is not right.',
				'WRONG_PASSWORD',
			);
		}
		this.attempts.succeed(source);
		const hash = await hashPassword(request.newPassword);
		return this.db.transaction(() => {
			this.storePasswordHash(hash);
			this.sessions.endAll({ except: sessionId });
			const device = this.devices.remember(this.sessions.deviceOf(sessionId));
			this.sessions.moveTo(device.id, sessionId);
			this.devices.forgetAll({ except: device.id });
			if (request.disconnectAgents) this.disconnectAgents();
			return device.secret;
		});
	}

	/** Ends a session from the settings page, and the trust in the browser it was on. */
	signOutDevice(sessionId: string): void {
		const deviceId = this.sessions.deviceOf(sessionId);
		this.sessions.end(sessionId);
		if (deviceId !== null) this.devices.forget(deviceId);
	}

	/** Who a token sent to `/mcp` belongs to, or null when it is unknown, expired or removed. */
	verifyBearer(token: string): BearerAccess | null {
		if (token.startsWith(AgentTokenPrefix)) return this.agentTokens.verify(token);
		if (token.startsWith(OauthAccessTokenPrefix)) return this.oauth.verify(token);
		return null;
	}

	removeExpired(): void {
		this.sessions.removeExpired();
		this.devices.removeExpired();
		this.oauth.removeExpired();
		this.clients.removeUnused();
		this.attempts.forgetOld();
	}

	/** One at a time, because each check takes 64 MiB and a flood of them would use up the memory. */
	private checkPassword(password: string): Promise<boolean> {
		const hash = this.readPasswordHash();
		const check = this.passwordQueue.then(() => matchesPassword(password, hash ?? DecoyHash));
		this.passwordQueue = check.catch(() => undefined);
		// Read again, so that the old password cannot start a session while a new one is being set.
		return check.then((matches) => matches && hash !== null && this.readPasswordHash() === hash);
	}

	private disconnectAgents(): void {
		this.agentTokens.removeAll();
		this.oauth.removeAllConnections();
	}

	private readPasswordHash(): string | null {
		const row = this.db
			.select({ value: SettingsTable.value })
			.from(SettingsTable)
			.where(eq(SettingsTable.key, passwordKey))
			.get();
		return row?.value ?? null;
	}

	private storePasswordHash(value: string): void {
		const updatedAt = this.clock().toISOString();
		this.db
			.insert(SettingsTable)
			.values({ key: passwordKey, value, updatedAt })
			.onConflictDoUpdate({ target: SettingsTable.key, set: { value, updatedAt } })
			.run();
	}
}
