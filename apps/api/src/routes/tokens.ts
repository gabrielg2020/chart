import { CreateAccessTokenRequestSchema } from '@chart/contract';
import { Hono } from 'hono';
import { type OwnerEnv, requireOwner } from '../middleware/access.ts';
import type { AccessService } from '../services/access/index.ts';
import { readBody } from './request.ts';

export function tokenRoutes(access: AccessService): Hono<OwnerEnv> {
	const app = new Hono<OwnerEnv>();
	const owner = requireOwner(access);

	app.get('/api/tokens', owner, (c) => c.json({ tokens: access.agentTokens.list() }));

	app.post('/api/tokens', owner, async (c) => {
		const request = await readBody(c, CreateAccessTokenRequestSchema);
		return c.json(access.agentTokens.create(request), 201);
	});

	app.delete('/api/tokens/:id', owner, (c) => {
		access.agentTokens.remove(c.req.param('id'));
		return c.body(null, 204);
	});

	return app;
}
