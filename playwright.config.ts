import { defineConfig, devices } from '@playwright/test';
import { OwnerPassword, SignedInState } from './e2e/owner.ts';

const port = 8789;
const address = `http://localhost:${port}`;
const data = 'test-results/server';

export default defineConfig({
	testDir: 'e2e',
	fullyParallel: true,
	workers: 4,
	timeout: 30_000,
	expect: { timeout: 7_000 },
	reporter: [['list']],
	use: {
		baseURL: address,
		viewport: { width: 1440, height: 900 },
		trace: 'retain-on-failure',
		locale: 'en-GB',
	},
	projects: [
		{ name: 'sign-in', testMatch: 'signIn.setup.ts' },
		{
			name: 'desktop',
			testMatch: '*.spec.ts',
			dependencies: ['sign-in'],
			use: {
				...devices['Desktop Chrome'],
				viewport: { width: 1440, height: 900 },
				storageState: SignedInState,
			},
		},
	],
	webServer: {
		// The real build with a new database each time, never the one in `data`.
		command: [
			'npm run build -w @chart/api',
			'npm run build -w @chart/web',
			`rm -rf ${data}`,
			`mkdir -p ${data}`,
			`printf %s "$OWNER_PASSWORD" | node apps/api/dist/setPassword.js --stdin`,
			'exec node apps/api/dist/index.js',
		].join(' && '),
		env: {
			NODE_ENV: 'production',
			PORT: String(port),
			PUBLIC_URL: address,
			DATABASE_PATH: `${import.meta.dirname}/${data}/chart.db`,
			LOG_LEVEL: 'warn',
			OWNER_PASSWORD: OwnerPassword,
		},
		url: `${address}/api/health`,
		reuseExistingServer: false,
		timeout: 60_000,
	},
});
