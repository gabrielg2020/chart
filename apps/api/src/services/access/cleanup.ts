import type { Logger } from 'pino';
import type { AccessService } from './index.ts';

const hourInMs = 60 * 60 * 1_000;

/** Removes what has expired now and every hour, without keeping the process alive. */
export function scheduleAccessCleanup(
	access: AccessService,
	logger: Pick<Logger, 'error'>,
	everyInMs = hourInMs,
): () => void {
	const run = (): void => {
		try {
			access.removeExpired();
		} catch (error) {
			logger.error({ err: error }, 'Could not remove expired sessions and tokens');
		}
	};
	run();
	const timer = setInterval(run, everyInMs).unref();
	return () => clearInterval(timer);
}
