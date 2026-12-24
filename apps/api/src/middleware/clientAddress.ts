import { isIP } from 'node:net';
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

const cloudflareHeader = 'cf-connecting-ip';

/**
 * The address to count a visitor's attempts by. The header counts only behind the tunnel, which
 * overwrites whatever the visitor sent.
 */
export function clientAddress(c: Context, trustProxy: boolean): string {
	const forwarded = trustProxy ? c.req.header(cloudflareHeader)?.trim() : undefined;
	if (forwarded && isIP(forwarded)) return networkOf(forwarded);
	return networkOf(socketAddress(c));
}

function socketAddress(c: Context): string {
	// Only a real server has a socket. Tests call the app directly.
	const hasSocket = Boolean(c.env?.incoming ?? c.env?.server?.incoming);
	return (hasSocket ? getConnInfo(c).remote.address : undefined) ?? 'unknown';
}

/** Anyone can get a free IPv6 /48, so every address in one counts as the same visitor. */
export function networkOf(address: string): string {
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
	if (mapped) return mapped;
	if (isIP(address) !== 6) return address;
	const [head = '', tail] = (address.split('%')[0] ?? '').split('::');
	const start = head.split(':').filter(Boolean);
	const end = (tail ?? '').split(':').filter(Boolean);
	const zeros = tail === undefined ? 0 : 8 - start.length - end.length;
	const groups = [...start, ...Array<string>(Math.max(0, zeros)).fill('0'), ...end];
	const network = groups.slice(0, 3).map((group) => Number.parseInt(group, 16).toString(16));
	return `${network.join(':')}::/48`;
}
