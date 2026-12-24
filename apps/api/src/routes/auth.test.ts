import { describe, expect, it } from 'vitest';
import { DevicesTable, SessionsTable } from '../database/schema.ts';
import {
	type AccessHarness,
	CodeChallenge,
	CodeVerifier,
	createAccessHarness,
	Day,
	Hour,
	Minute,
	OwnerPassword,
	readCookie,
	Second,
} from '../testing/access.ts';

const newPassword = 'a different long password';
const linuxChrome =
	'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

async function tryPassword(
	{ call }: Pick<AccessHarness, 'call'>,
	password: string,
	address?: string,
): Promise<Response> {
	return await call('/api/auth/sign-in', {
		body: { password },
		...(address === undefined ? {} : { address }),
	});
}

/** An app the owner has let in, straight through the service. Returns its access token. */
async function connectApp({ access }: AccessHarness): Promise<string> {
	const redirectUri = 'https://app.example/callback';
	const { client_id: clientId } = access.clients.register({ redirect_uris: [redirectUri] }, 'app');
	const connectUrl = await access.oauth.authorise(
		new URLSearchParams({
			response_type: 'code',
			client_id: clientId,
			redirect_uri: redirectUri,
			code_challenge: CodeChallenge,
			code_challenge_method: 'S256',
		}),
		'owner',
	);
	const id = connectUrl.split('/').at(-1) ?? '';
	const answered = access.oauth.answerRequest(id, { decision: 'allow', scope: 'write' });
	const tokens = access.oauth.grantTokens(
		new URLSearchParams({
			grant_type: 'authorization_code',
			client_id: clientId,
			redirect_uri: redirectUri,
			code_verifier: CodeVerifier,
			code: new URL(answered).searchParams.get('code') ?? '',
		}),
	);
	return tokens.access_token;
}

describe('signing in', () => {
	it('starts a session kept in a cookie that scripts and other sites cannot use', async () => {
		const harness = await createAccessHarness();
		const response = await tryPassword(harness, OwnerPassword);
		expect(response.status).toBe(204);
		const cookie = response.headers.get('set-cookie') ?? '';
		expect(cookie).toMatch(/^__Host-chart_session=[A-Za-z0-9_-]{43}; /);
		for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=15552000']) {
			expect(cookie.split('; ')).toContain(part);
		}
		const status = await harness.call('/api/auth/session', { cookie: readCookie(response) });
		expect(await status.json()).toEqual({ signedIn: true, passwordSet: true });
	});

	it('uses a plain cookie name over http on this computer, where browsers refuse the other', async () => {
		const harness = await createAccessHarness({ publicUrl: 'http://localhost:5174' });
		const response = await tryPassword(harness, OwnerPassword);
		const cookie = response.headers.get('set-cookie') ?? '';
		expect(cookie).toMatch(/^chart_session=/);
		expect(cookie).not.toContain('Secure');
		const sessions = await harness.call('/api/auth/sessions', { cookie: readCookie(response) });
		expect(sessions.status).toBe(200);
	});

	it('keeps only a hash of the cookie', async () => {
		const harness = await createAccessHarness();
		const secret = (await harness.signIn()).split('=')[1] ?? '';
		const stored = JSON.stringify(harness.db.select().from(SessionsTable).all());
		expect(secret).toHaveLength(43);
		expect(stored).not.toContain(secret);
	});

	it('answers the same whether the password is wrong or was never set', async () => {
		const wrong = await tryPassword(await createAccessHarness(), 'not the password');
		const unset = await tryPassword(
			await createAccessHarness({ withPassword: false }),
			'not the password',
		);
		expect(wrong.status).toBe(401);
		expect(unset.status).toBe(401);
		expect(await unset.json()).toEqual(await wrong.json());
		expect(wrong.headers.get('set-cookie')).toBeNull();
	});

	it('never adopts a session id the browser arrived with', async () => {
		const harness = await createAccessHarness();
		const planted = `__Host-chart_session=${'a'.repeat(43)}`;
		const first = await harness.signIn({ cookie: planted });
		expect(first).not.toBe(planted);
		expect((await harness.call('/api/tokens', { cookie: planted })).status).toBe(401);

		const second = await harness.signIn({ cookie: first });
		expect(second).not.toBe(first);
		expect((await harness.call('/api/tokens', { cookie: first })).status).toBe(401);
		expect((await harness.call('/api/tokens', { cookie: second })).status).toBe(200);
	});

	it('has no way to set the first password', async () => {
		const harness = await createAccessHarness({ withPassword: false });
		const response = await harness.call('/api/auth/password', {
			body: { currentPassword: 'anything at all', newPassword },
		});
		expect(response.status).toBe(401);
		expect(harness.access.isPasswordSet()).toBe(false);
	});

	it('signs out and forgets the cookie', async () => {
		const harness = await createAccessHarness();
		const cookie = await harness.signIn();
		const response = await harness.call('/api/auth/sign-out', { method: 'POST', cookie });
		expect(response.status).toBe(204);
		expect(response.headers.get('set-cookie')).toMatch(/^__Host-chart_session=; Max-Age=0/);
		expect((await harness.call('/api/auth/sessions', { cookie })).status).toBe(401);
	});
});

describe('guessing the password', () => {
	it('makes an address wait longer after each wrong password from the fifth on', async () => {
		const harness = await createAccessHarness();
		for (let attempt = 0; attempt < 5; attempt++) {
			expect((await tryPassword(harness, 'wrong')).status).toBe(401);
		}
		const blocked = await tryPassword(harness, OwnerPassword);
		expect(blocked.status).toBe(429);
		expect(blocked.headers.get('retry-after')).toBe('30');

		harness.advance(30 * Second);
		expect((await tryPassword(harness, 'wrong')).status).toBe(401);
		expect((await tryPassword(harness, 'wrong')).headers.get('retry-after')).toBe('60');
		harness.advance(59 * Second);
		expect((await tryPassword(harness, OwnerPassword)).status).toBe(429);
		harness.advance(Second);
		expect((await tryPassword(harness, OwnerPassword)).status).toBe(204);
		expect((await tryPassword(harness, 'wrong')).status).toBe(401);
		expect((await tryPassword(harness, 'wrong')).status).toBe(401);
	});

	it('never waits more than an hour', async () => {
		const harness = await createAccessHarness();
		for (let attempt = 0; attempt < 20; attempt++) {
			await tryPassword(harness, 'wrong');
			harness.advance(Hour);
		}
		await tryPassword(harness, 'wrong');
		expect((await tryPassword(harness, 'wrong')).headers.get('retry-after')).toBe('3600');
	});

	it('counts attempts sent all at once', async () => {
		const harness = await createAccessHarness();
		const answers = await Promise.all(
			Array.from({ length: 20 }, () => tryPassword(harness, 'wrong')),
		);
		expect(answers.filter(({ status }) => status === 401)).toHaveLength(5);
		expect(answers.filter(({ status }) => status === 429)).toHaveLength(15);
	});

	it('counts each address by itself, and an IPv6 network as one', async () => {
		const harness = await createAccessHarness();
		for (let attempt = 0; attempt < 5; attempt++) {
			await tryPassword(harness, 'wrong', `2001:db8:1:2::${attempt}`);
		}
		expect((await tryPassword(harness, 'wrong', '2001:db8:1:ffff::1')).status).toBe(429);
		expect((await tryPassword(harness, 'wrong', '2001:db8:2:2::1')).status).toBe(401);
		expect((await tryPassword(harness, 'wrong', '198.51.100.1')).status).toBe(401);
	});

	it('believes the address header only behind the tunnel', async () => {
		const harness = await createAccessHarness({ trustProxy: false });
		for (let attempt = 0; attempt < 5; attempt++) {
			await tryPassword(harness, 'wrong', `198.51.100.${attempt}`);
		}
		expect((await tryPassword(harness, 'wrong', '198.51.100.99')).status).toBe(429);
	});

	it('stops guesses spread over many addresses, but not the owner who is signed in', async () => {
		const harness = await createAccessHarness();
		const cookie = await harness.signIn();
		for (let guess = 0; guess < 100; guess++) {
			const response = await tryPassword(harness, 'wrong', `198.51.100.${guess}`);
			expect(response.status).toBe(401);
		}
		const blocked = await tryPassword(harness, OwnerPassword, '192.0.2.1');
		expect(blocked.status).toBe(429);

		expect((await harness.call('/api/auth/sessions', { cookie })).status).toBe(200);
		const change = await harness.call('/api/auth/password', {
			cookie,
			body: { currentPassword: OwnerPassword, newPassword },
		});
		expect(change.status).toBe(204);
	});

	it('gives strangers turns once there are too many, so the owner still gets in somewhere new', async () => {
		const harness = await createAccessHarness();
		const bots = Array.from({ length: 25 }, (_, index) => `198.51.100.${index}`);
		for (const bot of [...bots, ...bots, ...bots, ...bots]) {
			expect((await tryPassword(harness, 'wrong', bot)).status).toBe(401);
		}
		// Every bot asks again and is told to wait, and so is the owner behind them.
		for (const bot of bots) await tryPassword(harness, 'wrong', bot);
		const asked = await tryPassword(harness, OwnerPassword, '192.0.2.1');
		expect(asked.status).toBe(429);
		expect(asked.headers.get('retry-after')).toBe('260');

		harness.advance(259 * Second);
		const early = await tryPassword(harness, OwnerPassword, '192.0.2.1');
		expect(early.headers.get('retry-after')).toBe('1');
		harness.advance(Second);
		expect((await tryPassword(harness, OwnerPassword, '192.0.2.1')).status).toBe(204);
	});

	it('gives one guess for each turn, and keeps the usual waits for each address', async () => {
		const harness = await createAccessHarness();
		for (let guess = 0; guess < 100; guess++) {
			await tryPassword(harness, 'wrong', `198.51.100.${guess}`);
		}
		const stranger = '192.0.2.1';
		for (let turn = 0; turn < 4; turn++) {
			expect((await tryPassword(harness, 'wrong', stranger)).headers.get('retry-after')).toBe('10');
			harness.advance(10 * Second);
			expect((await tryPassword(harness, 'wrong', stranger)).status).toBe(401);
		}
		expect((await tryPassword(harness, 'wrong', stranger)).headers.get('retry-after')).toBe('10');
		harness.advance(10 * Second);
		expect((await tryPassword(harness, 'wrong', stranger)).status).toBe(401);
		expect((await tryPassword(harness, 'wrong', stranger)).headers.get('retry-after')).toBe('20');
	});

	it('stops handing out turns before a flood can fill the memory', async () => {
		const harness = await createAccessHarness();
		const guess = (index: number) =>
			tryPassword(harness, 'wrong', `10.${index >> 16}.${(index >> 8) & 255}.${index & 255}`);
		for (let index = 0; index < 460; index++) await guess(index);
		const late = await guess(460);
		expect(late.status).toBe(429);
		expect(late.headers.get('retry-after')).toBe('3610');
		harness.advance(20 * Second);
		expect((await guess(460)).headers.get('retry-after')).toBe('3590');
	});

	it('also limits guesses at the current password from a session someone took', async () => {
		const harness = await createAccessHarness();
		const cookie = await harness.signIn();
		const guess = () =>
			harness.call('/api/auth/password', {
				cookie,
				body: { currentPassword: 'wrong', newPassword },
			});
		for (let attempt = 0; attempt < 5; attempt++) expect((await guess()).status).toBe(403);
		expect((await guess()).status).toBe(429);
	});
});

describe('a browser the owner has signed in with before', () => {
	async function block(harness: AccessHarness): Promise<void> {
		for (let guess = 0; guess < 100; guess++) {
			await tryPassword(harness, 'wrong', `198.51.100.${guess}`);
		}
		for (let guess = 0; guess < 5; guess++) await tryPassword(harness, 'wrong');
	}

	async function signInBefore(harness: AccessHarness) {
		const response = await tryPassword(harness, OwnerPassword);
		return { session: readCookie(response), device: readCookie(response, 'device') };
	}

	function trySignIn(
		{ call }: AccessHarness,
		cookie: string,
		password = OwnerPassword,
	): Promise<Response> {
		return call('/api/auth/sign-in', { body: { password }, cookie });
	}

	it('gets in while strangers at the same address and everywhere else are blocked', async () => {
		const harness = await createAccessHarness({ trustProxy: false });
		const { session, device } = await signInBefore(harness);
		await harness.call('/api/auth/sign-out', { method: 'POST', cookie: session });
		await block(harness);
		expect((await tryPassword(harness, OwnerPassword)).status).toBe(429);
		expect((await trySignIn(harness, device)).status).toBe(204);
	});

	it('is known by a cookie scripts cannot read, stored as a hash and good for 400 days', async () => {
		const harness = await createAccessHarness();
		const response = await tryPassword(harness, OwnerPassword);
		const cookie = response.headers.getSetCookie()[1] ?? '';
		expect(cookie).toMatch(/^__Host-chart_device=[A-Za-z0-9_-]{43}; /);
		for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=34560000']) {
			expect(cookie.split('; ')).toContain(part);
		}
		const device = readCookie(response, 'device');
		const stored = JSON.stringify(harness.db.select().from(DevicesTable).all());
		expect(stored).not.toContain(device.split('=')[1]);

		harness.advance(400 * Day);
		await block(harness);
		expect((await trySignIn(harness, device)).status).toBe(429);
		harness.access.removeExpired();
		expect(harness.db.select().from(DevicesTable).all()).toEqual([]);
	});

	it('is not signed in by that cookie, and is limited too', async () => {
		const harness = await createAccessHarness();
		const { device } = await signInBefore(harness);
		expect((await harness.call('/api/tokens', { cookie: device })).status).toBe(401);
		for (let guess = 0; guess < 5; guess++) {
			expect((await trySignIn(harness, device, 'wrong')).status).toBe(401);
		}
		const blocked = await trySignIn(harness, device);
		expect(blocked.status).toBe(429);
		expect(blocked.headers.get('retry-after')).toBe('30');
		expect((await tryPassword(harness, OwnerPassword)).status).toBe(204);
	});

	it('gets a new cookie each time, which makes a copy of the old one useless', async () => {
		const harness = await createAccessHarness();
		const { device: copied } = await signInBefore(harness);
		const device = readCookie(await trySignIn(harness, copied), 'device');
		expect(device).not.toBe(copied);
		expect(harness.db.select().from(DevicesTable).all()).toHaveLength(1);
		await block(harness);
		expect((await trySignIn(harness, copied)).status).toBe(429);
		expect((await trySignIn(harness, device)).status).toBe(204);
	});

	it('is a stranger again once signed out from the settings page', async () => {
		const harness = await createAccessHarness();
		const lost = await signInBefore(harness);
		const cookie = await harness.signIn();
		const { sessions } = (await (await harness.call('/api/auth/sessions', { cookie })).json()) as {
			sessions: { id: string; current: boolean }[];
		};
		const other = sessions.find(({ current }) => !current);
		await harness.call(`/api/auth/sessions/${other?.id}`, { method: 'DELETE', cookie });
		await block(harness);
		expect((await trySignIn(harness, lost.device)).status).toBe(429);
		expect((await harness.call('/api/tokens', { cookie: lost.session })).status).toBe(401);
	});

	it('is a stranger again after a new password, unless it was the one that set it', async () => {
		const harness = await createAccessHarness();
		const other = await signInBefore(harness);
		const mine = await signInBefore(harness);
		await block(harness);
		const changed = await harness.call('/api/auth/password', {
			cookie: mine.session,
			body: { currentPassword: OwnerPassword, newPassword },
		});
		const renewed = readCookie(changed, 'device');
		expect((await trySignIn(harness, other.device, newPassword)).status).toBe(429);
		expect((await trySignIn(harness, mine.device, newPassword)).status).toBe(429);
		expect((await harness.call('/api/tokens', { cookie: mine.session })).status).toBe(200);
		expect((await trySignIn(harness, renewed, newPassword)).status).toBe(204);
	});
});

describe('sessions', () => {
	it('last 30 days from the last use', async () => {
		const harness = await createAccessHarness();
		const cookie = await harness.signIn();
		const isSignedIn = async () =>
			(await harness.call('/api/auth/sessions', { cookie })).status === 200;
		harness.advance(29 * Day);
		expect(await isSignedIn()).toBe(true);
		harness.advance(29 * Day);
		expect(await isSignedIn()).toBe(true);
		harness.advance(30 * Day);
		expect(await isSignedIn()).toBe(false);
	});

	it('end after 180 days however much they are used', async () => {
		const harness = await createAccessHarness();
		const cookie = await harness.signIn();
		for (let day = 0; day < 179; day += 1) {
			harness.advance(Day);
			expect((await harness.call('/api/auth/sessions', { cookie })).status).toBe(200);
		}
		harness.advance(Day);
		expect((await harness.call('/api/auth/sessions', { cookie })).status).toBe(401);
	});

	it('are listed with a device name and can be ended', async () => {
		const harness = await createAccessHarness();
		const other = await harness.signIn({ headers: { 'user-agent': linuxChrome } });
		harness.advance(Minute);
		const cookie = await harness.signIn();
		const { sessions } = (await (await harness.call('/api/auth/sessions', { cookie })).json()) as {
			sessions: { id: string; device: string; current: boolean }[];
		};
		expect(sessions.map(({ device, current }) => [device, current])).toEqual([
			['Unknown device', true],
			['Chrome on Linux', false],
		]);

		const end = () =>
			harness.call(`/api/auth/sessions/${sessions[1]?.id}`, { method: 'DELETE', cookie });
		expect((await end()).status).toBe(204);
		expect((await harness.call('/api/auth/sessions', { cookie: other })).status).toBe(401);
		expect(harness.access.sessions.isLive(sessions[1]?.id ?? '')).toBe(false);
		expect((await end()).status).toBe(404);
	});

	it('other than the current one end when the password changes', async () => {
		const harness = await createAccessHarness();
		const other = await harness.signIn();
		const cookie = await harness.signIn();
		const change = (body: object) => harness.call('/api/auth/password', { cookie, body });

		const wrong = await change({ currentPassword: 'not the password', newPassword });
		expect(wrong.status).toBe(403);
		const short = await change({ currentPassword: OwnerPassword, newPassword: 'too short' });
		expect(short.status).toBe(400);
		expect((await harness.call('/api/auth/sessions', { cookie: other })).status).toBe(200);

		const right = await change({ currentPassword: OwnerPassword, newPassword });
		expect(right.status).toBe(204);
		expect((await harness.call('/api/auth/sessions', { cookie: other })).status).toBe(401);
		expect((await harness.call('/api/auth/sessions', { cookie })).status).toBe(200);
		expect((await tryPassword(harness, OwnerPassword)).status).toBe(401);
		expect((await tryPassword(harness, newPassword)).status).toBe(204);
	});

	it('all end when the password is set from the command line', async () => {
		const harness = await createAccessHarness();
		const cookie = await harness.signIn();
		await harness.access.setPassword(newPassword);
		expect((await harness.call('/api/auth/sessions', { cookie })).status).toBe(401);
		expect(harness.db.select().from(DevicesTable).all()).toEqual([]);
	});

	it('cannot start with the old password while a new one is being set', async () => {
		const harness = await createAccessHarness({ withPassword: false });
		// At full strength, so that checking the old one is still going on when the new one is stored.
		await harness.access.setPassword(OwnerPassword);
		const cookie = await harness.signIn();
		const change = harness.call('/api/auth/password', {
			cookie,
			body: { currentPassword: OwnerPassword, newPassword },
		});
		const attempts = Array.from({ length: 5 }, async (_, index) => {
			await new Promise((resolve) => setTimeout(resolve, index * 25));
			return readCookie(await tryPassword(harness, OwnerPassword));
		});
		expect((await change).status).toBe(204);
		for (const late of (await Promise.all(attempts)).filter(Boolean)) {
			expect((await harness.call('/api/tokens', { cookie: late })).status).toBe(401);
		}
	});
});

describe('agents and apps when the password changes', () => {
	it.each([
		[undefined, true],
		[false, true],
		[true, false],
	])('with disconnectAgents %s, stay connected: %s', async (disconnectAgents, stay) => {
		const harness = await createAccessHarness();
		const cookie = await harness.signIn();
		const { secret } = harness.access.agentTokens.create({ name: 'Agent', scope: 'write' });
		const appToken = await connectApp(harness);
		const response = await harness.call('/api/auth/password', {
			cookie,
			body: { currentPassword: OwnerPassword, newPassword, disconnectAgents },
		});
		expect(response.status).toBe(204);
		expect(harness.access.verifyBearer(secret) !== null).toBe(stay);
		expect(harness.access.verifyBearer(appToken) !== null).toBe(stay);
		expect(harness.access.oauth.listConnections()).toHaveLength(stay ? 1 : 0);
	});
});

describe('requests from elsewhere', () => {
	it.each([
		['another site', { origin: 'https://evil.com' }],
		['a sandboxed frame', { origin: 'null' }],
		['a lookalike', { origin: 'https://chart.test.evil.com' }],
		['the same host over http', { origin: 'http://chart.test' }],
		['a sibling host, without an origin', { origin: '', 'sec-fetch-site': 'same-site' }],
		['a client that says nothing about itself', { origin: '' }],
	])('are refused from %s', async (_name, { origin, ...headers }) => {
		const harness = await createAccessHarness();
		const cookie = await harness.signIn();
		const response = await harness.app.request(`${harness.publicUrl}/api/tokens`, {
			method: 'POST',
			headers: {
				cookie,
				'content-type': 'application/json',
				...headers,
				...(origin ? { origin } : {}),
			},
			body: JSON.stringify({ name: 'Planted', scope: 'write' }),
		});
		expect(response.status).toBe(403);
		expect(harness.access.agentTokens.list()).toEqual([]);
	});

	it('cannot sign the owner in to a session of their choosing', async () => {
		const harness = await createAccessHarness();
		const response = await harness.call('/api/auth/sign-in', {
			body: { password: OwnerPassword },
			headers: { origin: 'https://evil.com' },
		});
		expect(response.status).toBe(403);
		expect(response.headers.get('set-cookie')).toBeNull();
	});

	it('may leave out the origin when the browser vouches for them', async () => {
		const harness = await createAccessHarness();
		const cookie = await harness.signIn();
		const response = await harness.app.request(`${harness.publicUrl}/api/auth/sign-out`, {
			method: 'POST',
			headers: { cookie, 'sec-fetch-site': 'same-origin' },
		});
		expect(response.status).toBe(204);
	});

	it.each(['text/plain', 'application/x-www-form-urlencoded', 'application/jsonp'])(
		'must send JSON, not %s',
		async (type) => {
			const harness = await createAccessHarness();
			const cookie = await harness.signIn();
			const response = await harness.call('/api/tokens', {
				cookie,
				body: { name: 'Planted', scope: 'write' },
				headers: { 'content-type': type },
			});
			expect(response.status).toBe(400);
		},
	);
});

it('refuses every owner route without a session', async () => {
	const harness = await createAccessHarness();
	const routes: [string, string][] = [
		['POST', '/api/auth/sign-out'],
		['POST', '/api/auth/password'],
		['GET', '/api/auth/sessions'],
		['DELETE', '/api/auth/sessions/x'],
		['GET', '/api/tokens'],
		['POST', '/api/tokens'],
		['DELETE', '/api/tokens/x'],
		['GET', '/api/connections'],
		['DELETE', '/api/connections/x'],
		['GET', '/api/oauth/requests/x'],
		['POST', '/api/oauth/requests/x'],
	];
	for (const [method, path] of routes) {
		const response = await harness.call(path, { method });
		expect([method, path, response.status]).toEqual([method, path, 401]);
	}
});
