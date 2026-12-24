import { describe, expect, it } from 'vitest';
import { isSafeAppAddress, safeReturnAddress, signInAddress } from './returnAddress.ts';

const origin = 'https://chart.example.com';

describe('safeReturnAddress', () => {
	it.each([
		['/charts/abc123?page=2#shape', '/charts/abc123?page=2#shape'],
		['/connect/req_1', '/connect/req_1'],
		['/oauth/authorize?client_id=a&state=b%2Fc', '/oauth/authorize?client_id=a&state=b%2Fc'],
	])('keeps %s', (value, expected) => {
		expect(safeReturnAddress(value, origin)).toBe(expected);
	});

	it.each([
		null,
		'',
		'charts/abc',
		'https://elsewhere.example/',
		'//elsewhere.example/',
		'/\\elsewhere.example/',
		'/\t/elsewhere.example/',
		'/.//elsewhere.example/',
		'/a/..//elsewhere.example/',
		'javascript:alert(1)',
		'/sign-in?return=/sign-in',
	])('turns %j into the dashboard', (value) => {
		expect(safeReturnAddress(value, origin)).toBe('/');
	});
});

describe('signInAddress', () => {
	it('survives the trip through the query string', () => {
		const address = signInAddress({ pathname: '/charts/abc', search: '?a=1&b=2', hash: '#c' });
		const value = new URL(address, origin).searchParams.get('return');
		expect(safeReturnAddress(value, origin)).toBe('/charts/abc?a=1&b=2#c');
	});

	it('never points sign-in back at itself', () => {
		const from = { pathname: '/sign-in', search: '?return=%2Fsettings', hash: '' };
		expect(signInAddress(from)).toBe('/sign-in');
	});
});

describe('isSafeAppAddress', () => {
	it.each(['https://claude.ai/api/mcp/auth_callback', 'http://localhost:4000/', 'cursor://back'])(
		'allows %s',
		(value) => {
			expect(isSafeAppAddress(value)).toBe(true);
		},
	);

	it.each(['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,hello', '/relative'])(
		'refuses %s',
		(value) => {
			expect(isSafeAppAddress(value)).toBe(false);
		},
	);
});
