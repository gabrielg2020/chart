import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type BetterSqlite3 from 'better-sqlite3';
import type { Logger } from 'pino';
import type { BackupConfig } from '../config/types.ts';

/** Timers stand still while a machine sleeps, so the clock is looked at again at least this often. */
const longestWaitInMs = 60 * 60 * 1000;

const backupPattern = /^chart-(\d{4}-\d{2}-\d{2})\.db$/;

function formatLocalDate(date: Date): string {
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${date.getFullYear()}-${month}-${day}`;
}

async function listBackups(dir: string): Promise<string[]> {
	return (await readdir(dir)).filter((name) => backupPattern.test(name)).sort();
}

/** Saves a dated copy of the live database and removes all but the newest `keep`. */
export async function backUpDatabase(
	sqlite: BetterSqlite3.Database,
	{ dir, keep }: Pick<BackupConfig, 'dir' | 'keep'>,
	now: Date,
): Promise<string> {
	await mkdir(dir, { recursive: true });
	const path = join(dir, `chart-${formatLocalDate(now)}.db`);
	const unfinishedPath = `${path}.part`;
	await rm(unfinishedPath, { force: true });
	await sqlite.backup(unfinishedPath);
	await rename(unfinishedPath, path);

	const backups = await listBackups(dir);
	await Promise.all(backups.slice(0, -keep).map((name) => rm(join(dir, name))));
	return path;
}

export function findNextBackupTime(now: Date, hour: number): Date {
	const next = new Date(now);
	next.setHours(hour, 0, 0, 0);
	if (next <= now) {
		next.setDate(next.getDate() + 1);
	}
	return next;
}

/** Runs every night, and once at startup if the machine was off when today's was due. */
export function scheduleBackups(
	sqlite: BetterSqlite3.Database,
	config: BackupConfig,
	logger: Logger,
): () => void {
	let timer: NodeJS.Timeout;

	async function run(): Promise<void> {
		try {
			const path = await backUpDatabase(sqlite, config, new Date());
			logger.info({ path }, 'Database backed up');
		} catch (error) {
			logger.error({ err: error }, 'Database backup failed');
		}
	}

	async function runIfMissed(): Promise<void> {
		const now = new Date();
		const today = `chart-${formatLocalDate(now)}.db`;
		const backups = await listBackups(config.dir).catch((): string[] => []);
		if (now.getHours() >= config.hour && !backups.includes(today)) {
			await run();
		}
	}

	function waitUntil(due: Date): void {
		const delay = Math.min(due.getTime() - Date.now(), longestWaitInMs);
		timer = setTimeout(() => {
			if (Date.now() < due.getTime()) {
				waitUntil(due);
			} else {
				void run().finally(scheduleNext);
			}
		}, delay);
		timer.unref();
	}

	function scheduleNext(): void {
		waitUntil(findNextBackupTime(new Date(), config.hour));
	}

	void runIfMissed();
	scheduleNext();
	return () => clearTimeout(timer);
}
