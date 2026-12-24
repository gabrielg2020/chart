import { TooManyRequestsError } from '../../utils/errors.ts';

export type Clock = () => Date;

const second = 1_000;
const minute = 60 * second;
const hour = 60 * minute;

/** The key for a limit that is not divided between visitors. */
const everyone = 'everyone';

interface WindowOptions {
	clock: Clock;
	limit: number;
	windowInMs: number;
}

/** Allows a number of uses in any stretch of time, counted separately for each key. */
export class WindowLimit {
	private readonly uses = new Map<string, number[]>();

	constructor(private readonly options: WindowOptions) {}

	take(key: string): void {
		const now = this.options.clock().getTime();
		const [oldest] = this.recent(key, now);
		if (oldest !== undefined && this.isReached(key)) {
			throw tooMany(`Limit reached for ${key}`, oldest + this.options.windowInMs - now);
		}
		this.add(key);
	}

	isReached(key: string): boolean {
		return this.recent(key, this.options.clock().getTime()).length >= this.options.limit;
	}

	add(key: string): void {
		const now = this.options.clock().getTime();
		this.uses.set(key, [...this.recent(key, now), now]);
	}

	giveBack(key: string): void {
		this.uses.set(key, (this.uses.get(key) ?? []).slice(0, -1));
	}

	forgetOld(): void {
		const now = this.options.clock().getTime();
		for (const key of this.uses.keys()) {
			if (this.recent(key, now).length === 0) this.uses.delete(key);
		}
	}

	private recent(key: string, now: number): number[] {
		return (this.uses.get(key) ?? []).filter((at) => at > now - this.options.windowInMs);
	}
}

interface Failures {
	count: number;
	lastAt: number;
	blockedUntil: number;
}

export interface AttemptSource {
	key: string;
	/** False for a browser or session the owner has already proved to be theirs. */
	isStranger: boolean;
}

/**
 * Five wrong passwords are free, then each one doubles the wait, up to an hour. That is counted for
 * each source. Strangers are also counted together: past a limit they get turns, one every few
 * seconds, so that a flood of guesses slows the owner on a new device down but never shuts them out.
 */
export class PasswordAttempts {
	static readonly FreeFailures = 5;
	static readonly StrangerLimit = 100;
	static readonly TurnInMs = 10 * second;

	private static readonly firstWaitInMs = 30 * second;
	private static readonly longestWaitInMs = hour;
	private static readonly forgetAfterInMs = 24 * hour;
	/** How long a turn is kept for someone who is not back for it on time. */
	private static readonly turnLifeInMs = 10 * minute;
	/** Past this no more turns are given, so that a flood cannot fill the memory. */
	private static readonly longestQueueInMs = hour;

	private readonly failures = new Map<string, Failures>();
	private readonly turns = new Map<string, number>();
	private readonly strangers: WindowLimit;
	private lastTurnAt = 0;

	constructor(private readonly clock: Clock) {
		this.strangers = new WindowLimit({
			clock,
			limit: PasswordAttempts.StrangerLimit,
			windowInMs: hour,
		});
	}

	/**
	 * Counts the attempt as a failure before the password is checked, so that many sent at once
	 * cannot all get in before the first one is found to be wrong.
	 */
	begin({ key, isStranger }: AttemptSource): void {
		const now = this.clock().getTime();
		const isCrowded = isStranger && this.strangers.isReached(everyone);
		const turnAt = this.turns.get(key);
		if (turnAt !== undefined && now <= turnAt + PasswordAttempts.turnLifeInMs) {
			if (isCrowded && now < turnAt) {
				throw tooMany(`${key} is waiting for a turn`, turnAt - now);
			}
			// Taking the turn was already counted against this source.
			this.turns.delete(key);
			this.strangers.add(everyone);
			return;
		}

		const known = this.failures.get(key);
		if (known && now < known.blockedUntil) {
			throw tooMany(`Too many wrong passwords from ${key}`, known.blockedUntil - now);
		}
		if (isCrowded) {
			const nextTurnAt = Math.max(this.lastTurnAt, now) + PasswordAttempts.TurnInMs;
			if (nextTurnAt - now > PasswordAttempts.longestQueueInMs) {
				throw tooMany('Too many strangers are waiting', nextTurnAt - now);
			}
			this.lastTurnAt = nextTurnAt;
			this.turns.set(key, nextTurnAt);
			this.countFailure(key, now);
			throw tooMany(
				`Too many wrong passwords from strangers, ${key} gets a turn`,
				nextTurnAt - now,
			);
		}
		this.countFailure(key, now);
		if (isStranger) this.strangers.add(everyone);
	}

	succeed({ key, isStranger }: AttemptSource): void {
		this.failures.delete(key);
		if (isStranger) this.strangers.giveBack(everyone);
	}

	forgetOld(): void {
		const now = this.clock().getTime();
		for (const [key, { lastAt }] of this.failures) {
			if (lastAt <= now - PasswordAttempts.forgetAfterInMs) this.failures.delete(key);
		}
		for (const [key, turnAt] of this.turns) {
			if (turnAt < now - PasswordAttempts.turnLifeInMs) this.turns.delete(key);
		}
		this.strangers.forgetOld();
	}

	private countFailure(key: string, now: number): void {
		const known = this.failures.get(key);
		const isRecent = known && now - known.lastAt < PasswordAttempts.forgetAfterInMs;
		const count = (isRecent ? known.count : 0) + 1;
		const doublings = count - PasswordAttempts.FreeFailures;
		const wait = Math.min(
			PasswordAttempts.firstWaitInMs * 2 ** doublings,
			PasswordAttempts.longestWaitInMs,
		);
		this.failures.set(key, { count, lastAt: now, blockedUntil: doublings < 0 ? 0 : now + wait });
	}
}

function tooMany(message: string, waitInMs: number): TooManyRequestsError {
	return new TooManyRequestsError(message, undefined, Math.max(1, Math.ceil(waitInMs / second)));
}
