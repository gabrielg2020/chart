import { type DatabaseConnection, openDatabase } from '../database/index.ts';

/** Works whichever folder the tests are started from. */
export const TestMigrationsDir = `${import.meta.dirname}/../../drizzle`;

/** A fresh database in memory with every table in place. */
export function openTestDatabase(): DatabaseConnection {
	return openDatabase({ path: ':memory:', migrationsDir: TestMigrationsDir });
}
