import { Hono } from 'hono';
import { expect, it } from 'vitest';
import { clientAddress, networkOf } from './clientAddress.ts';

it.each([
	['203.0.113.7', '203.0.113.7'],
	['::ffff:203.0.113.7', '203.0.113.7'],
	['2001:db8:1:2:3:4:5:6', '2001:db8:1::/48'],
	['2001:0DB8:0001:0002::1', '2001:db8:1::/48'],
	['2001:db8::1', '2001:db8:0::/48'],
	['::1', '0:0:0::/48'],
	['fe80::1%eth0', 'fe80:0:0::/48'],
	['unknown', 'unknown'],
])('counts %s as %s', (address, network) => {
	expect(networkOf(address)).toBe(network);
});

it('reads the socket, and the header only when told to trust it', async () => {
	const env = { incoming: { socket: { remoteAddress: '::ffff:172.18.0.2' } } };
	const ask = async (trustProxy: boolean, header: string): Promise<string> => {
		const app = new Hono().get('/', (c) => c.text(clientAddress(c, trustProxy)));
		const response = await app.request('/', { headers: { 'cf-connecting-ip': header } }, env);
		return response.text();
	};
	expect(await ask(true, '203.0.113.7')).toBe('203.0.113.7');
	expect(await ask(false, '203.0.113.7')).toBe('172.18.0.2');
	expect(await ask(true, '203.0.113.7, 10.0.0.1')).toBe('172.18.0.2');
	expect(await ask(true, '')).toBe('172.18.0.2');
});
