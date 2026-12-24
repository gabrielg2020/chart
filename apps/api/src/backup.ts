import { existsSync } from 'node:fs';
import { Config } from './config/index.ts';
import { openDatabase } from './database/index.ts';
import { backUpDatabase } from './services/backup.ts';
import { keepFilesPrivate } from './services/privateFiles.ts';
import { Logger } from './utils/logger.ts';

if (!existsSync(Config.database.path)) {
	Logger.fatal({ path: Config.database.path }, 'There is no database here to back up');
	process.exit(1);
}

keepFilesPrivate(Config, Logger);
const connection = openDatabase(Config.database);
try {
	const path = await backUpDatabase(connection.sqlite, Config.backup, new Date());
	Logger.info({ path }, 'Database backed up');
} catch (error) {
	Logger.fatal({ err: error }, 'Database backup failed');
	process.exitCode = 1;
} finally {
	connection.close();
}
