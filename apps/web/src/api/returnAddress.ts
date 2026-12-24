const signInPath = '/sign-in';
const returnParameter = 'return';

/** Where to go after signing in. Anything that could leave this site, or loop, becomes the dashboard. */
export function safeReturnAddress(value: string | null, origin: string): string {
	if (!value?.startsWith('/')) return '/';
	let address: URL;
	try {
		address = new URL(value, origin);
	} catch {
		return '/';
	}
	if (address.origin !== origin || address.pathname === signInPath) return '/';
	const path = `${address.pathname}${address.search}${address.hash}`;
	// `/.//elsewhere.example` parses as our own origin but leaves a path that a browser reads as another host.
	return path.startsWith('//') ? '/' : path;
}

export function signInAddress(from: { pathname: string; search: string; hash: string }): string {
	const back = `${from.pathname}${from.search}${from.hash}`;
	if (back === '/' || from.pathname === signInPath) return signInPath;
	return `${signInPath}?${new URLSearchParams({ [returnParameter]: back })}`;
}

export function readReturnAddress(location: { search: string; origin: string }): string {
	return safeReturnAddress(
		new URLSearchParams(location.search).get(returnParameter),
		location.origin,
	);
}

/** Schemes a browser would run or render as this page, rather than leave it. */
const unsafeSchemes = new Set(['javascript:', 'data:', 'vbscript:', 'blob:', 'file:', 'about:']);

/** An app may be sent back to a web address or to its own scheme, but never to a script. */
export function isSafeAppAddress(value: string): boolean {
	try {
		return !unsafeSchemes.has(new URL(value).protocol);
	} catch {
		return false;
	}
}
