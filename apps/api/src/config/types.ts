export interface AppConfig {
	application: ApplicationConfig;
	database: DatabaseConfig;
	assets: AssetsConfig;
	backup: BackupConfig;
}

export interface ApplicationConfig {
	nodeEnv: 'development' | 'production' | 'test';
	logLevel: 'debug' | 'info' | 'warn' | 'error';
	/** Which of this machine's addresses to listen on. `0.0.0.0` lets the whole network in. */
	host: string;
	port: number;
	/** The address the browser uses, such as `https://chart.example.com`. Never ends in a slash. */
	publicUrl: string;
	/** Take the visitor's address from `CF-Connecting-IP`, which only a proxy in front may set. */
	trustProxy: boolean;
	isProduction: boolean;
}

export interface DatabaseConfig {
	path: string;
	migrationsDir: string;
}

export interface AssetsConfig {
	/** The built web app. Served in production only, because Vite serves it in development. */
	webDir: string;
	iconsDir: string;
	fontsDir: string;
}

export interface BackupConfig {
	dir: string;
	keep: number;
	/** Local hour of the day, 0 to 23. */
	hour: number;
}

export class ConfigValidationError extends Error {
	readonly code = 'CONFIG_INVALID';

	constructor(
		message: string,
		public readonly invalidFields: string[],
	) {
		super(message);
		this.name = 'ConfigValidationError';
	}
}
