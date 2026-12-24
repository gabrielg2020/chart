export interface PublicRoute {
	method: 'GET' | 'POST' | 'ALL';
	/** As it is registered, with `:name` for one part of a path and a final `*` for the rest. */
	path: string;
}

/**
 * The only routes that answer without a session. Everything else under `/api` is refused before it
 * reaches a handler, and a test walks every registered route to prove it.
 */
export const PublicRoutes: readonly PublicRoute[] = [
	{ method: 'GET', path: '/api/health' },
	{ method: 'GET', path: '/api/auth/session' },
	{ method: 'POST', path: '/api/auth/sign-in' },
	{ method: 'GET', path: '/api/shared/:token' },
	{ method: 'GET', path: '/api/shared/:token/export' },

	// Agents and their apps bring their own proof, which these check for themselves.
	{ method: 'GET', path: '/.well-known/oauth-protected-resource' },
	{ method: 'GET', path: '/.well-known/oauth-protected-resource/mcp' },
	{ method: 'GET', path: '/.well-known/oauth-authorization-server' },
	{ method: 'POST', path: '/oauth/register' },
	{ method: 'GET', path: '/oauth/authorize' },
	{ method: 'POST', path: '/oauth/token' },
	{ method: 'POST', path: '/oauth/revoke' },
	{ method: 'ALL', path: '/mcp' },

	{ method: 'GET', path: '/icons/*' },
	{ method: 'GET', path: '/fonts/*' },
	{ method: 'GET', path: '/assets/*' },
	{ method: 'GET', path: '*' },
];

function toPattern(path: string): RegExp {
	const source = path
		.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
		.replace(/:[A-Za-z]+/g, '[^/]+')
		.replace(/\*$/, '.*');
	return new RegExp(`^${source}$`);
}

const publicApiRoutes = PublicRoutes.filter(({ path }) => path.startsWith('/api/')).map(
	({ method, path }) => ({ method, pattern: toPattern(path) }),
);

export function isPublicApiRoute(method: string, path: string): boolean {
	const asked = method === 'HEAD' ? 'GET' : method;
	return publicApiRoutes.some((route) => route.method === asked && route.pattern.test(path));
}
