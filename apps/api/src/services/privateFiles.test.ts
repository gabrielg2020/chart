import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pino from 'pino';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { keepFilesPrivate } from './privateFiles.ts';

const logger = pino({ level: 'silent' });
let folder: string;
let usualMask: number;

beforeEach(() => {
	usualMask = process.umask(0o022);
	folder = mkdtempSync(join(tmpdir(), 'chart-private-test-'));
});

afterEach(() => {
	process.umask(usualMask);
	rmSync(folder, { recursive: true });
});

function modeOf(name: string): string {
	return (statSync(join(folder, name)).mode & 0o777).toString(8);
}

const config = () => ({
	database: { path: join(folder, 'chart.db'), migrationsDir: '' },
	backup: { dir: join(folder, 'backups'), keep: 14, hour: 3 },
});

it('closes the files that exist to everyone else, and any made later', () => {
	mkdirSync(join(folder, 'backups'));
	const old = ['chart.db', 'chart.db-wal', 'chart.db-shm', 'backups/chart-2026-12-23.db'];
	for (const name of [...old, 'backups/notes.txt']) writeFileSync(join(folder, name), '');
	expect(modeOf('chart.db')).toBe('644');

	keepFilesPrivate(config(), logger);
	writeFileSync(join(folder, 'later.db'), '');
	expect([...old, 'later.db'].map(modeOf)).toEqual(['600', '600', '600', '600', '600']);
	expect(modeOf('backups/notes.txt')).toBe('644');
});

it('does not mind that there is nothing yet', () => {
	expect(() => keepFilesPrivate(config(), logger)).not.toThrow();
});
