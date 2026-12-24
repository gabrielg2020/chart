const longestAddress = 2_000;
const loopbackNames = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Printable ASCII with no user name, fragment or backslash, which browsers and libraries read differently. */
const plainAddress = /^https?:\/\/[^/?#@\\\s]+(?:[/?][^#\\\s]*)?$/;
const printableAscii = /^[\x21-\x7e]+$/;

function isLoopback(url: URL): boolean {
	return url.protocol === 'http:' && loopbackNames.has(url.hostname);
}

/** Whether an app may ask to be sent back here: any https address, or this computer over http. */
export function isAllowedRedirect(address: string): boolean {
	if (address.length > longestAddress) return false;
	if (!plainAddress.test(address) || !printableAscii.test(address)) return false;
	if (!URL.canParse(address)) return false;
	const url = new URL(address);
	return url.protocol === 'https:' || isLoopback(url);
}

/** Exact, apart from the port of a loopback address, which native apps pick each time (RFC 8252). */
export function matchesRedirect(registered: string, requested: string): boolean {
	if (!isAllowedRedirect(registered) || !isAllowedRedirect(requested)) return false;
	if (registered === requested) return true;
	const known = new URL(registered);
	const wanted = new URL(requested);
	return (
		isLoopback(known) &&
		isLoopback(wanted) &&
		known.hostname === wanted.hostname &&
		known.pathname === wanted.pathname &&
		known.search === wanted.search
	);
}

/** Adds the answer to the address, keeping any query it already has. */
export function withAnswer(address: string, answer: Record<string, string | null>): string {
	const url = new URL(address);
	for (const [name, value] of Object.entries(answer)) {
		if (value !== null) url.searchParams.set(name, value);
	}
	return url.href;
}
