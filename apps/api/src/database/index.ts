import { accessSync, constants, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

export interface DatabaseOptions {
	path: string;
	migrationsDir: string;
}

export type ChartDatabase = BetterSQLite3Database;

export interface DatabaseConnection {
	db: ChartDatabase;
	sqlite: BetterSqlite3.Database;
	close(): void;
}

/** Opens the database file, creating it if needed, and brings its tables up to date. */
export function openDatabase({ path, migrationsDir }: DatabaseOptions): DatabaseConnection {
	if (path !== ':memory:') {
		mkdirSync(dirname(path), { recursive: true });
		// SQLite opens a file it cannot write to as read-only, and would only fail at the first save.
		if (existsSync(path)) {
			accessSync(path, constants.R_OK | constants.W_OK);
		}
	}
	const sqlite = new BetterSqlite3(path);
	sqlite.pragma('journal_mode = WAL');
	sqlite.pragma('synchronous = NORMAL');
	sqlite.pragma('busy_timeout = 5000');
	const db = drizzle(sqlite);
	// Off while migrating, because SQLite rebuilds a table by dropping it, which would cascade.
	sqlite.pragma('foreign_keys = OFF');
	migrate(db, { migrationsFolder: migrationsDir });
	sqlite.pragma('foreign_keys = ON');
	return { db, sqlite, close: () => sqlite.close() };
}
