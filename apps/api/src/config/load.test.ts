import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from './load.ts';
import { ConfigValidationError } from './types.ts';

let folder: string;
let production: NodeJS.ProcessEnv;

beforeAll(() => {
	folder = mkdtempSync(join(tmpdir(), 'chart-config-test-'));
	for (const name of ['web', 'icons', 'fonts']) mkdirSync(join(folder, name));
	writeFileSync(join(folder, 'web', 'index.html'), '');
	production = {
		NODE_ENV: 'production',
		PUBLIC_URL: 'https://chart.example.com',
		WEB_DIR: join(folder, 'web'),
		ICONS_DIR: join(folder, 'icons'),
		FONTS_DIR: join(folder, 'fonts'),
	};
});

afterAll(() => rmSync(folder, { recursive: true }));

function findInvalidFields(source: NodeJS.ProcessEnv): string[] {
	try {
		loadConfig(source);
	} catch (error) {
		if (error instanceof ConfigValidationError) return error.invalidFields.toSorted();
		throw error;
	}
	return [];
}

describe('loadConfig', () => {
	it('needs nothing set in development', () => {
		const root = resolve(import.meta.dirname, '../../../..');
		expect(loadConfig({})).toEqual({
			application: {
				nodeEnv: 'development',
				logLevel: 'info',
				host: '127.0.0.1',
				port: 8788,
				publicUrl: 'http://localhost:5174',
				trustProxy: false,
				isProduction: false,
			},
			database: {
				path: join(root, 'data/chart.db'),
				migrationsDir: join(root, 'apps/api/drizzle'),
			},
			assets: {
				webDir: join(root, 'apps/web/dist'),
				iconsDir: join(root, 'packages/catalogue/icons'),
				fontsDir: join(root, 'packages/diagram/fonts'),
			},
			backup: { dir: join(root, 'data/backups'), keep: 14, hour: 3 },
		});
	});

	it('treats empty and blank strings as unset', () => {
		const names = [
			'NODE_ENV',
			'LOG_LEVEL',
			'HOST',
			'PORT',
			'PUBLIC_URL',
			'TRUST_PROXY',
			'DATABASE_PATH',
			'MIGRATIONS_DIR',
			'WEB_DIR',
			'ICONS_DIR',
			'FONTS_DIR',
			'BACKUP_DIR',
			'BACKUP_KEEP',
			'BACKUP_HOUR',
		];
		for (const blank of ['', '  ']) {
			expect(loadConfig(Object.fromEntries(names.map((name) => [name, blank])))).toEqual(
				loadConfig({}),
			);
		}
	});

	it('starts relative paths from the API folder, and keeps backups beside the database', () => {
		const config = loadConfig({ DATABASE_PATH: 'elsewhere/chart.db' });
		const api = resolve(import.meta.dirname, '../..');
		expect(config.database.path).toBe(join(api, 'elsewhere/chart.db'));
		expect(config.backup.dir).toBe(join(api, 'elsewhere/backups'));
	});

	it('must be told its address in production', () => {
		expect(loadConfig(production).application).toMatchObject({
			publicUrl: 'https://chart.example.com',
			isProduction: true,
		});
		expect(findInvalidFields({ ...production, PUBLIC_URL: '' })).toEqual(['PUBLIC_URL']);
	});

	it.each([
		['https://chart.example.com/', 'https://chart.example.com'],
		['HTTPS://Chart.Example.com:443', 'https://chart.example.com'],
		['http://localhost:8788', 'http://localhost:8788'],
	])('reads %s as %s', (value, origin) => {
		expect(loadConfig({ ...production, PUBLIC_URL: value }).application.publicUrl).toBe(origin);
	});

	it.each([
		'chart.example.com',
		'http://chart.example.com',
		'http://localhost.example.com',
		'https://chart.example.com/app',
		'https://chart.example.com/?a=b',
		'https://me:secret@chart.example.com',
		'ftp://chart.example.com',
	])('refuses %s as the address', (value) => {
		expect(findInvalidFields({ ...production, PUBLIC_URL: value })).toEqual(['PUBLIC_URL']);
	});

	it('refuses to start in production without a built web app, icons or fonts', () => {
		expect(
			findInvalidFields({
				...production,
				WEB_DIR: '/nowhere',
				ICONS_DIR: '/nowhere',
				FONTS_DIR: '/nowhere',
			}),
		).toEqual(['FONTS_DIR', 'ICONS_DIR', 'WEB_DIR']);
	});

	it('reports every bad value at once', () => {
		const source = {
			PORT: 'http',
			LOG_LEVEL: 'loud',
			PUBLIC_URL: 'nowhere',
			TRUST_PROXY: 'maybe',
			BACKUP_HOUR: '24',
			BACKUP_KEEP: '0',
			MIGRATIONS_DIR: '/nowhere',
		};
		expect(findInvalidFields(source)).toEqual(Object.keys(source).toSorted());
		expect(() => loadConfig(source)).toThrow(/PORT.*PUBLIC_URL.*MIGRATIONS_DIR/s);
	});
});
