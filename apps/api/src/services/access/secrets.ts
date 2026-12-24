import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

/** 256 random bits. The prefix lets people and secret scanners tell what a leaked one is. */
export function createSecret(prefix = ''): string {
	return `${prefix}${randomBytes(32).toString('base64url')}`;
}

export function createId(): string {
	return randomUUID();
}

/** One fast round is enough, because every secret hashed here is random and long. */
export function hashSecret(secret: string): string {
	return createHash('sha256').update(secret).digest('base64url');
}

/** Takes the same time wherever the two differ, and whatever their lengths. */
export function isSameSecret(left: string, right: string): boolean {
	const digest = (text: string): Buffer => createHash('sha256').update(text).digest();
	return timingSafeEqual(digest(left), digest(right));
}
