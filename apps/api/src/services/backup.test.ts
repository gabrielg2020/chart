import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../database/index.ts';
import { TestMigrationsDir } from '../testing/database.ts';
import { createTestServices, type TestServices } from '../testing/fixtures.ts';
import { backUpDatabase, findNextBackupTime, scheduleBackups } from './backup.ts';
import { Owner } from './charts.ts';

let api: TestServices;
let folder: string;
let dir: string;

beforeEach(async () => {
	api = createTestServices();
	folder = await mkdtemp(join(tmpdir(), 'chart-test-'));
	dir = join(folder, 'backups');
});

afterEach(async () => {
	api.connection.close();
	await rm(folder, { recursive: true, force: true });
});

function addChart(title: string): void {
	api.charts.create({ title, folder: null }, Owner);
}

function readTable(sqlite: BetterSqlite3.Database, table = 'charts'): unknown[] {
	return sqlite.prepare(`select * from ${table}`).all();
}

describe('backUpDatabase', () => {
	it('saves a dated copy that opens and holds the same rows', async () => {
		addChart('Checkout');
		addChart('Payments');
		const path = await backUpDatabase(
			api.connection.sqlite,
			{ dir, keep: 14 },
			new Date(2026, 11, 22, 3),
		);
		expect(path).toBe(join(dir, 'chart-2026-12-22.db'));
		expect(await readdir(dir)).toEqual(['chart-2026-12-22.db']);

		const copy = new BetterSqlite3(path, { readonly: true });
		try {
			expect(copy.pragma('integrity_check', { simple: true })).toBe('ok');
			expect(readTable(copy)).toHaveLength(2);
			expect(readTable(copy)).toEqual(readTable(api.connection.sqlite));
		} finally {
			copy.close();
		}
	});

	it('copies a database file that is open and has just been written to', async () => {
		const live = openDatabase({ path: join(folder, 'live.db'), migrationsDir: TestMigrationsDir });
		try {
			live.sqlite
				.prepare(
					`insert into settings (key, value, updated_at) values ('one', 'two', '2026-12-22')`,
				)
				.run();
			const path = await backUpDatabase(live.sqlite, { dir, keep: 14 }, new Date(2026, 11, 22));
			const restored = openDatabase({ path, migrationsDir: TestMigrationsDir });
			try {
				expect(readTable(restored.sqlite, 'settings')).toHaveLength(1);
			} finally {
				restored.close();
			}
		} finally {
			live.close();
		}
	});

	it('keeps only the newest copies, across a change of year', async () => {
		for (const day of [29, 30, 31, 32, 33]) {
			await backUpDatabase(api.connection.sqlite, { dir, keep: 3 }, new Date(2026, 11, day));
		}
		expect((await readdir(dir)).sort()).toEqual([
			'chart-2026-12-31.db',
			'chart-2027-01-01.db',
			'chart-2027-01-02.db',
		]);
	});

	it('replaces the copy from earlier the same day', async () => {
		const today = new Date(2026, 11, 22);
		await backUpDatabase(api.connection.sqlite, { dir, keep: 2 }, today);
		addChart('Later');
		const path = await backUpDatabase(api.connection.sqlite, { dir, keep: 2 }, today);
		expect(await readdir(dir)).toHaveLength(1);
		const copy = new BetterSqlite3(path, { readonly: true });
		try {
			expect(readTable(copy)).toHaveLength(1);
		} finally {
			copy.close();
		}
	});

	it('neither counts nor removes unrelated files', async () => {
		await backUpDatabase(api.connection.sqlite, { dir, keep: 1 }, new Date(2026, 11, 21));
		const unrelated = ['a-note.txt', 'chart-2020-01-01.db.bak', 'chart.db'];
		for (const name of unrelated) {
			await writeFile(join(dir, name), 'mine');
		}
		await backUpDatabase(api.connection.sqlite, { dir, keep: 1 }, new Date(2026, 11, 22));
		expect((await readdir(dir)).sort()).toEqual([...unrelated, 'chart-2026-12-22.db'].sort());
	});
});

describe('findNextBackupTime', () => {
	it('is later today before the hour', () => {
		expect(findNextBackupTime(new Date(2026, 11, 22, 2, 59, 59), 3)).toEqual(
			new Date(2026, 11, 22, 3),
		);
	});

	it('is tomorrow after the hour, or exactly on it', () => {
		const tomorrow = new Date(2026, 11, 23, 3);
		expect(findNextBackupTime(new Date(2026, 11, 22, 3), 3)).toEqual(tomorrow);
		expect(findNextBackupTime(new Date(2026, 11, 22, 3, 0, 1), 3)).toEqual(tomorrow);
		expect(findNextBackupTime(new Date(2026, 11, 22, 23), 3)).toEqual(tomorrow);
	});

	it('rolls over the end of the year', () => {
		expect(findNextBackupTime(new Date(2026, 11, 31, 12), 0)).toEqual(new Date(2027, 0, 1, 0));
	});
});

describe('scheduleBackups', () => {
	it('saves a copy at startup when today’s was missed', async () => {
		const stop = scheduleBackups(
			api.connection.sqlite,
			{ dir, keep: 14, hour: 0 },
			pino({ level: 'silent' }),
		);
		try {
			await vi.waitFor(async () => {
				expect(await readdir(dir)).toEqual([
					expect.stringMatching(/^chart-\d{4}-\d{2}-\d{2}\.db$/),
				]);
			});
		} finally {
			stop();
		}
	});

	it('catches up within the hour after the machine has slept past the time', async () => {
		vi.useFakeTimers({
			toFake: ['setTimeout', 'clearTimeout', 'Date'],
			now: new Date(2026, 5, 1, 0, 30),
		});
		const stop = scheduleBackups(
			api.connection.sqlite,
			{ dir, keep: 14, hour: 3 },
			pino({ level: 'silent' }),
		);
		try {
			vi.setSystemTime(new Date(2026, 5, 1, 9, 0));
			await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
			vi.useRealTimers();
			await vi.waitFor(async () => {
				expect(await readdir(dir)).toEqual(['chart-2026-06-01.db']);
			});
		} finally {
			stop();
			vi.useRealTimers();
		}
	});
});
