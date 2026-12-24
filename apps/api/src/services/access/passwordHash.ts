import { type Argon2Parameters, argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export interface PasswordCost {
	/** In KiB. */
	memory: number;
	passes: number;
	parallelism: number;
}

/** About 80 ms and 64 MiB a guess, well above the usual minimum for Argon2id. */
export const DefaultPasswordCost: PasswordCost = { memory: 65_536, passes: 3, parallelism: 1 };

const algorithm = 'argon2id';
const saltLength = 16;
const keyLength = 32;
const hashPattern =
	/^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

const deriveKey = promisify(
	(parameters: Argon2Parameters, done: (error: Error | null, key: Buffer) => void): void =>
		argon2(algorithm, parameters, done),
);

function encode(bytes: Buffer): string {
	return bytes.toString('base64').replaceAll('=', '');
}

function format(cost: PasswordCost, salt: Buffer, key: Buffer): string {
	const parameters = `m=${cost.memory},t=${cost.passes},p=${cost.parallelism}`;
	return `$${algorithm}$v=19$${parameters}$${encode(salt)}$${encode(key)}`;
}

/** A hash that no password matches, checked when none is set so that the answer takes as long. */
export const DecoyHash = format(
	DefaultPasswordCost,
	randomBytes(saltLength),
	randomBytes(keyLength),
);

/** The same characters can be typed as different code points on another keyboard or system. */
function normalise(password: string): string {
	return password.normalize('NFC');
}

/** Writes its own settings into the hash, so they can be raised later without breaking old ones. */
export async function hashPassword(
	password: string,
	cost: PasswordCost = DefaultPasswordCost,
): Promise<string> {
	const salt = randomBytes(saltLength);
	const key = await deriveKey({
		...cost,
		message: normalise(password),
		nonce: salt,
		tagLength: keyLength,
	});
	return format(cost, salt, key);
}

export async function matchesPassword(password: string, hash: string): Promise<boolean> {
	const [, memory, passes, parallelism, salt, key] = hashPattern.exec(hash) ?? [];
	if (!salt || !key) return false;
	const expected = Buffer.from(key, 'base64');
	const actual = await deriveKey({
		message: normalise(password),
		nonce: Buffer.from(salt, 'base64'),
		memory: Number(memory),
		passes: Number(passes),
		parallelism: Number(parallelism),
		tagLength: expected.length,
	});
	return timingSafeEqual(actual, expected);
}
