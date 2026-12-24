import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { type AppConfig, ConfigValidationError } from './types.ts';

/** `apps/api`, whether this runs from `src/config` or is bundled into `dist`. */
export const ApiRoot = findApiRoot(import.meta.dirname);

function findApiRoot(from: string): string {
	let folder = from;
	while (!existsSync(join(folder, 'package.json'))) {
		const parent = dirname(folder);
		if (parent === folder) return process.cwd();
		folder = parent;
	}
	return folder;
}

/** Compose passes unset variables through as empty strings, which should count as unset. */
const optionalText = z
	.string()
	.trim()
	.transform((value) => (value === '' ? undefined : value))
	.optional();

const wholeNumber = (fallback: number, min: number, max: number) =>
	optionalText
		.transform((value) => (value === undefined ? fallback : Number(value)))
		.pipe(z.int().min(min).max(max));

const path = (fallback: string) =>
	optionalText.transform((value) => resolve(ApiRoot, value ?? fallback));

const EnvironmentSchema = z.object({
	NODE_ENV: optionalText.pipe(z.enum(['development', 'production', 'test']).default('development')),
	LOG_LEVEL: optionalText.pipe(z.enum(['debug', 'info', 'warn', 'error']).default('info')),
	HOST: optionalText.pipe(z.string().default('127.0.0.1')),
	PORT: wholeNumber(8788, 1, 65_535),
	PUBLIC_URL: optionalText,
	TRUST_PROXY: optionalText
		.transform((value) => value?.toLowerCase())
		.pipe(z.enum(['true', 'false']).default('false'))
		.transform((value) => value === 'true'),
	DATABASE_PATH: path('../../data/chart.db'),
	MIGRATIONS_DIR: path('drizzle'),
	WEB_DIR: path('../web/dist'),
	ICONS_DIR: path('../../packages/catalogue/icons'),
	FONTS_DIR: path('../../packages/diagram/fonts'),
	BACKUP_DIR: optionalText,
	BACKUP_KEEP: wholeNumber(14, 1, 365),
	BACKUP_HOUR: wholeNumber(3, 0, 23),
});
type Environment = z.infer<typeof EnvironmentSchema>;

const localNames = new Set(['localhost', '127.0.0.1', '[::1]']);

function readPublicUrl(value: string | undefined, isProduction: boolean): string | null {
	if (value === undefined) return isProduction ? null : 'http://localhost:5174';
	if (!URL.canParse(value)) return null;
	const url = new URL(value);
	const isSafe =
		url.protocol === 'https:' || (url.protocol === 'http:' && localNames.has(url.hostname));
	const isBare = url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password;
	const isAllowed = isProduction ? isSafe : isSafe || url.protocol === 'http:';
	return isAllowed && isBare ? url.origin : null;
}

/** Folders the app cannot run without. An unbuilt web app only matters where it is served. */
function findMissingFolders(source: NodeJS.ProcessEnv, isProduction: boolean): string[] {
	const locate = (value: string | undefined, fallback: string): string =>
		resolve(ApiRoot, value?.trim() || fallback);
	const needed: Record<string, string> = {
		MIGRATIONS_DIR: join(locate(source.MIGRATIONS_DIR, 'drizzle'), 'meta', '_journal.json'),
	};
	if (isProduction) {
		needed.WEB_DIR = join(locate(source.WEB_DIR, '../web/dist'), 'index.html');
		needed.ICONS_DIR = locate(source.ICONS_DIR, '../../packages/catalogue/icons');
		needed.FONTS_DIR = locate(source.FONTS_DIR, '../../packages/diagram/fonts');
	}
	return Object.keys(needed).filter((name) => !existsSync(needed[name] as string));
}

function validateConfig(source: NodeJS.ProcessEnv): Environment & { PUBLIC_URL: string } {
	const result = EnvironmentSchema.safeParse(source);
	const invalidFields = result.success
		? []
		: [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];

	const isProduction = source.NODE_ENV?.trim() === 'production';
	const publicUrl = readPublicUrl(source.PUBLIC_URL?.trim() || undefined, isProduction);
	if (publicUrl === null) invalidFields.push('PUBLIC_URL');
	invalidFields.push(...findMissingFolders(source, isProduction));

	if (!result.success || publicUrl === null || invalidFields.length > 0) {
		throw new ConfigValidationError(
			`Missing or invalid environment variables: ${invalidFields.join(', ')}`,
			invalidFields,
		);
	}
	return { ...result.data, PUBLIC_URL: publicUrl };
}

export function loadConfig(source: NodeJS.ProcessEnv): AppConfig {
	const env = validateConfig(source);
	return {
		application: {
			nodeEnv: env.NODE_ENV,
			logLevel: env.LOG_LEVEL,
			host: env.HOST,
			port: env.PORT,
			publicUrl: env.PUBLIC_URL,
			trustProxy: env.TRUST_PROXY,
			isProduction: env.NODE_ENV === 'production',
		},
		database: { path: env.DATABASE_PATH, migrationsDir: env.MIGRATIONS_DIR },
		assets: { webDir: env.WEB_DIR, iconsDir: env.ICONS_DIR, fontsDir: env.FONTS_DIR },
		backup: {
			dir: env.BACKUP_DIR
				? resolve(ApiRoot, env.BACKUP_DIR)
				: join(dirname(env.DATABASE_PATH), 'backups'),
			keep: env.BACKUP_KEEP,
			hour: env.BACKUP_HOUR,
		},
	};
}
