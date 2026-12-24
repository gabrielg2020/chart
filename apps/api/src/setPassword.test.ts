import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { type DatabaseConnection, openDatabase } from './database/index.ts';
import { AccessService } from './services/access/index.ts';

const apiRoot = join(import.meta.dirname, '..');
const migrationsDir = join(apiRoot, 'drizzle');
const attempt = {
	address: '203.0.113.7',
	userAgent: '',
	previousSecret: undefined,
	deviceSecret: undefined,
};

let folder = '';
let connection: DatabaseConnection;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), 'chart-password-'));
	connection = openDatabase({ path: join(folder, 'chart.db'), migrationsDir });
});

afterEach(async () => {
	connection.close();
	await rm(folder, { recursive: true });
});

function run(args: string[], input: string): Promise<{ code: number | null; output: string }> {
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, ['--import', 'tsx', 'src/setPassword.ts', ...args], {
			cwd: apiRoot,
			env: {
				...process.env,
				NODE_ENV: 'development',
				PUBLIC_URL: 'http://localhost:5174',
				DATABASE_PATH: join(folder, 'chart.db'),
			},
		});
		let output = '';
		child.stdout.on('data', (chunk) => {
			output += chunk;
		});
		child.stderr.on('data', (chunk) => {
			output += chunk;
		});
		child.on('error', reject);
		child.on('close', (code) => resolve({ code, output }));
		child.stdin.end(input);
	});
}

it('sets the password from standard input while the app is running, and ends every session', async () => {
	const access = new AccessService({ db: connection.db, publicUrl: 'http://localhost:5174' });
	const session = access.sessions.start('');
	const { secret } = access.agentTokens.create({ name: 'Agent', scope: 'read' });
	const { code, output } = await run(['--stdin'], 'spaces  matter here \n');
	expect({ code, output }).toMatchObject({ code: 0 });
	expect(output).toContain('Agents and apps are still connected');
	expect(access.verifyBearer(secret)).not.toBeNull();
	expect(output).not.toContain('spaces');
	expect(access.sessions.isLive(session.id)).toBe(false);
	await expect(access.signIn({ ...attempt, password: 'spaces  matter here' })).rejects.toThrow();
	await expect(
		access.signIn({ ...attempt, password: 'spaces  matter here ' }),
	).resolves.toBeDefined();
}, 20_000);

it('also disconnects agents when asked to', async () => {
	const access = new AccessService({ db: connection.db, publicUrl: 'http://localhost:5174' });
	const { secret } = access.agentTokens.create({ name: 'Agent', scope: 'read' });
	const { code, output } = await run(['--stdin', '--disconnect-agents'], 'long enough password\n');
	expect({ code, output }).toMatchObject({ code: 0 });
	expect(output).toContain('every agent and app disconnected');
	expect(access.verifyBearer(secret)).toBeNull();
}, 20_000);

it.each([
	['a password that is too short', ['--stdin'], 'short\n', 'Use at least 12 characters'],
	['no terminal to ask in', [], 'long enough password\n', 'Use --stdin'],
])(
	'refuses %s and changes nothing',
	async (_name, args, input, message) => {
		const { code, output } = await run(args, input);
		expect(code).toBe(1);
		expect(output).toContain(message);
		const access = new AccessService({ db: connection.db, publicUrl: 'http://localhost:5174' });
		expect(access.isPasswordSet()).toBe(false);
	},
	20_000,
);
