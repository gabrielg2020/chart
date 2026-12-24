import { serve } from '@hono/node-server';
import { Config } from './config/index.ts';
import { type DatabaseConnection, openDatabase } from './database/index.ts';
import { createMcpEndpoint } from './mcp/server.ts';
import { createApp } from './routes/app.ts';
import { scheduleAccessCleanup } from './services/access/cleanup.ts';
import { AccessService } from './services/access/index.ts';
import { warnAboutAccess } from './services/access/startupWarnings.ts';
import { scheduleBackups } from './services/backup.ts';
import { ChartService } from './services/charts.ts';
import { createPictures } from './services/pictures.ts';
import { keepFilesPrivate } from './services/privateFiles.ts';
import { Logger } from './utils/logger.ts';

const dropConnectionsAfterInMs = 1_000;
const shutdownLimitInMs = 5_000;

function connect(): DatabaseConnection {
	try {
		keepFilesPrivate(Config, Logger);
		const connection = openDatabase(Config.database);
		Logger.info({ path: Config.database.path }, 'Database ready');
		return connection;
	} catch (error) {
		Logger.fatal({ err: error, path: Config.database.path }, 'Could not open the database');
		process.exit(1);
	}
}

const connection = connect();
const { host, port, publicUrl, trustProxy } = Config.application;
const stopping = new AbortController();

const access = new AccessService({ db: connection.db, publicUrl, trustProxy });
const charts = new ChartService({ db: connection.db, publicUrl, logger: Logger });
const pictures = createPictures(Config.assets);
const mcp = createMcpEndpoint({
	charts,
	access,
	pictures: pictures.owner,
	publicUrl,
	logger: Logger,
});
warnAboutAccess(access, Logger);

const app = createApp({
	charts,
	access,
	pictures,
	config: Config.application,
	logger: Logger,
	assets: Config.assets,
	mcp,
	stopping: stopping.signal,
});
const stopBackups = scheduleBackups(connection.sqlite, Config.backup, Logger);
const stopCleanup = scheduleAccessCleanup(access, Logger);

const server = serve({ fetch: app.fetch, hostname: host, port }, (address) => {
	Logger.info({ host, port: address.port, publicUrl }, 'API listening');
});
server.on('error', (error) => {
	Logger.fatal({ err: error }, 'Could not start the API');
	process.exit(1);
});

function shutDown(): void {
	if (stopping.signal.aborted) return;
	Logger.info('Shutting down');
	stopBackups();
	stopCleanup();
	stopping.abort();
	void pictures.close();
	void mcp.close().catch((error: unknown) => {
		Logger.warn({ err: error }, 'Could not close the MCP endpoint tidily');
	});
	server.close(() => {
		connection.close();
		process.exit(0);
	});
	if ('closeAllConnections' in server) {
		server.closeIdleConnections();
		setTimeout(() => server.closeAllConnections(), dropConnectionsAfterInMs).unref();
	}
	setTimeout(() => process.exit(1), shutdownLimitInMs).unref();
}
process.on('SIGINT', shutDown);
process.on('SIGTERM', shutDown);
