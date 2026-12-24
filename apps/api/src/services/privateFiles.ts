import { chmodSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Logger } from 'pino';
import type { AppConfig } from '../config/types.ts';

const nobodyElse = 0o077;
const ownerOnly = 0o600;

/**
 * Makes sure that only the user this runs as can read the database and its backups, both the files
 * there are and any made from now on.
 */
export function keepFilesPrivate(
	{ database, backup }: Pick<AppConfig, 'database' | 'backup'>,
	logger: Logger,
): void {
	process.umask(nobodyElse);
	const backups = existsSync(backup.dir)
		? readdirSync(backup.dir).filter((name) => /^chart-.*\.db/.test(name))
		: [];
	const files = [
		...['', '-wal', '-shm'].map((ending) => `${database.path}${ending}`),
		...backups.map((name) => join(backup.dir, name)),
	];
	for (const path of files.filter((file) => existsSync(file))) {
		try {
			chmodSync(path, ownerOnly);
		} catch (error) {
			logger.warn({ err: error, path }, 'Could not stop other users from reading this file');
		}
	}
}
