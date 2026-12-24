import type { AccessToken, CreateAccessTokenResponse } from '@chart/contract';
import { expect, it } from 'vitest';
import { AccessTokensTable } from '../database/schema.ts';
import { type AccessHarness, createAccessHarness, Day, Second } from '../testing/access.ts';

async function createToken(
	{ call, signIn }: AccessHarness,
	body = { name: 'Laptop agent', scope: 'read' },
): Promise<CreateAccessTokenResponse & { cookie: string }> {
	const cookie = await signIn();
	const response = await call('/api/tokens', { cookie, body });
	expect(response.status).toBe(201);
	return { ...((await response.json()) as CreateAccessTokenResponse), cookie };
}

async function listTokens({ call }: AccessHarness, cookie: string): Promise<AccessToken[]> {
	const response = await call('/api/tokens', { cookie });
	return ((await response.json()) as { tokens: AccessToken[] }).tokens;
}

it('shows a token once and keeps only its hash', async () => {
	const harness = await createAccessHarness();
	const { token, secret, cookie } = await createToken(harness);
	expect(secret).toMatch(/^cht_[A-Za-z0-9_-]{43}$/);
	expect(secret.endsWith(token.hint)).toBe(true);
	expect(await listTokens(harness, cookie)).toEqual([token]);
	const stored = JSON.stringify(harness.db.select().from(AccessTokensTable).all());
	expect(stored).not.toContain(secret.slice(4));
});

it('lets an agent in with the name and scope the owner chose, until it is removed', async () => {
	const harness = await createAccessHarness();
	const { token, secret, cookie } = await createToken(harness);
	harness.advance(400 * Day);
	const caller = harness.access.verifyBearer(secret);
	expect(caller).toMatchObject({
		actor: { kind: 'agent', name: 'Laptop agent' },
		scope: 'read',
		clientId: `token:${token.id}`,
	});
	expect(caller?.expiresAt).toBeGreaterThan(Date.parse('2027-04-05T12:00:00Z') / Second);

	harness.advance(-400 * Day);
	await harness.call(`/api/tokens/${token.id}`, { method: 'DELETE', cookie });
	expect(harness.access.verifyBearer(secret)).toBeNull();
});

it('writes down when a token was used at most once a minute', async () => {
	const harness = await createAccessHarness();
	const { secret, cookie } = await createToken(harness);
	const lastUsedAt = async () => (await listTokens(harness, cookie))[0]?.lastUsedAt;
	expect(await lastUsedAt()).toBeNull();
	harness.access.verifyBearer(secret);
	const first = await lastUsedAt();
	expect(first).not.toBeNull();
	harness.advance(59 * Second);
	harness.access.verifyBearer(secret);
	expect(await lastUsedAt()).toBe(first);
	harness.advance(Second);
	harness.access.verifyBearer(secret);
	expect(await lastUsedAt()).not.toBe(first);
});

it.each(['', 'cht_', 'cht_wrong', 'cha_wrong', 'chr_wrong', 'Bearer cht_wrong'])(
	'knows nobody by %j',
	async (secret) => {
		const { access } = await createAccessHarness();
		expect(access.verifyBearer(secret)).toBeNull();
	},
);
