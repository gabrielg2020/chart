import type { Logger } from 'pino';
import type { AccessService } from './index.ts';

/** Says at startup what would otherwise only show up as an owner who cannot sign in. */
export function warnAboutAccess(access: AccessService, logger: Pick<Logger, 'warn'>): void {
	if (!access.isPasswordSet()) {
		logger.warn('No password is set, so nobody can sign in. Run: npm run set-password');
	}
	if (access.publicUrl.startsWith('https://') && !access.trustProxy) {
		logger.warn(
			'PUBLIC_URL is https but TRUST_PROXY is false. Behind a proxy or tunnel, everyone then counts as one visitor, and a stranger guessing passwords can stop you signing in on a new device. Set TRUST_PROXY=true if every request arrives through Cloudflare',
		);
	}
}
