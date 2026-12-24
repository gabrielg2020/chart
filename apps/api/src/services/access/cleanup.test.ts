import { expect, it, vi } from 'vitest';
import { SessionsTable } from '../../database/schema.ts';
import { createAccessHarness, Day } from '../../testing/access.ts';
import { scheduleAccessCleanup } from './cleanup.ts';

it('runs at once and then every hour, and carries on after a failure', async () => {
	const harness = await createAccessHarness();
	await harness.signIn();
	harness.advance(31 * Day);
	const logger = { error: vi.fn() };
	vi.useFakeTimers();
	try {
		const removeExpired = vi.spyOn(harness.access, 'removeExpired');
		const stop = scheduleAccessCleanup(harness.access, logger);
		expect(harness.db.select().from(SessionsTable).all()).toEqual([]);

		removeExpired.mockImplementationOnce(() => {
			throw new TypeError('Database is locked');
		});
		vi.advanceTimersByTime(2 * 60 * 60 * 1_000);
		expect(logger.error).toHaveBeenCalledTimes(1);
		expect(removeExpired).toHaveBeenCalledTimes(3);
		stop();
		expect(vi.getTimerCount()).toBe(0);
	} finally {
		vi.useRealTimers();
	}
});

it('does not keep the process open', async () => {
	const { access } = await createAccessHarness();
	const before = process.getActiveResourcesInfo().filter((name) => name === 'Timeout').length;
	const stop = scheduleAccessCleanup(access, { error: vi.fn() });
	const after = process.getActiveResourcesInfo().filter((name) => name === 'Timeout').length;
	stop();
	expect(after).toBe(before);
});
