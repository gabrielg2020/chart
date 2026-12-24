import {
	ChangePasswordRequestSchema,
	type SessionResponse,
	type SignedInSession,
	SignInRequestSchema,
} from '@chart/contract';
import { Hono } from 'hono';
import {
	clearDeviceCookie,
	clearSessionCookie,
	findSession,
	type OwnerEnv,
	readDeviceCookie,
	readSessionCookie,
	requireOwner,
	writeDeviceCookie,
	writeSessionCookie,
} from '../middleware/access.ts';
import { clientAddress } from '../middleware/clientAddress.ts';
import type { AccessService } from '../services/access/index.ts';
import { readBody } from './request.ts';

export function authRoutes(access: AccessService): Hono<OwnerEnv> {
	const app = new Hono<OwnerEnv>();
	const owner = requireOwner(access);

	app.get('/api/auth/session', (c) => {
		const response: SessionResponse = {
			signedIn: findSession(c, access) !== null,
			passwordSet: access.isPasswordSet(),
		};
		return c.json(response);
	});

	app.post('/api/auth/sign-in', async (c) => {
		const { password } = await readBody(c, SignInRequestSchema);
		const { sessionSecret, deviceSecret } = await access.signIn({
			password,
			address: clientAddress(c, access.trustProxy),
			userAgent: c.req.header('user-agent') ?? '',
			previousSecret: readSessionCookie(c, access),
			deviceSecret: readDeviceCookie(c, access),
		});
		writeSessionCookie(c, access, sessionSecret);
		writeDeviceCookie(c, access, deviceSecret);
		return c.body(null, 204);
	});

	app.post('/api/auth/sign-out', owner, (c) => {
		access.sessions.end(c.get('sessionId'));
		clearSessionCookie(c, access);
		return c.body(null, 204);
	});

	app.post('/api/auth/password', owner, async (c) => {
		const request = await readBody(c, ChangePasswordRequestSchema);
		writeDeviceCookie(c, access, await access.changePassword(request, c.get('sessionId')));
		return c.body(null, 204);
	});

	app.get('/api/auth/sessions', owner, (c) => {
		const sessions: SignedInSession[] = access.sessions.list(c.get('sessionId'));
		return c.json({ sessions });
	});

	app.delete('/api/auth/sessions/:id', owner, (c) => {
		const id = c.req.param('id');
		access.signOutDevice(id);
		if (id === c.get('sessionId')) {
			clearSessionCookie(c, access);
			clearDeviceCookie(c, access);
		}
		return c.body(null, 204);
	});

	return app;
}
