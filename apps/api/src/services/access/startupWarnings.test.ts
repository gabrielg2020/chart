import { expect, it, vi } from 'vitest';
import { createAccessHarness } from '../../testing/access.ts';
import { warnAboutAccess } from './startupWarnings.ts';

it.each([
	['https://chart.test', false, true, ['TRUST_PROXY']],
	['https://chart.test', true, true, []],
	['http://localhost:5174', false, true, []],
	['http://localhost:5174', false, false, ['No password']],
])('at %s, trusting the proxy %s, password set %s, warns of %j', async (...given) => {
	const [publicUrl, trustProxy, withPassword, expected] = given;
	const { access } = await createAccessHarness({ publicUrl, trustProxy, withPassword });
	const warn = vi.fn();
	warnAboutAccess(access, { warn });
	expect(warn.mock.calls.flat()).toEqual(expected.map((text) => expect.stringContaining(text)));
});
