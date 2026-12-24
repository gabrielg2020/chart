import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import { NewPasswordSchema } from '@chart/contract';
import { Config } from './config/index.ts';
import { openDatabase } from './database/index.ts';
import { AccessService } from './services/access/index.ts';
import { keepFilesPrivate } from './services/privateFiles.ts';
import { ServiceError } from './utils/errors.ts';
import { Logger } from './utils/logger.ts';
import { parseWith } from './utils/validation.ts';

const usage = `Sets the password for Chart and signs out every browser.

  npm run set-password                          asks for it twice
  npm run set-password -- --stdin               reads it from standard input, for scripts
  npm run set-password -- --disconnect-agents   also removes every access token and connected app`;

class SetPasswordError extends ServiceError {
	constructor(message: string, code: string) {
		super(message, code, 400, message);
	}
}

/** Asks without showing what is typed. */
async function ask(question: string): Promise<string> {
	const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
	const prompt = createInterface({ input: process.stdin, output: silent, terminal: true });
	// Only now that the terminal has stopped echoing, or the first letters typed could show.
	process.stdout.write(question);
	const cancelled = new Promise<never>((_resolve, reject) => {
		prompt.once('close', () => reject(new SetPasswordError('Cancelled.', 'CANCELLED')));
	});
	cancelled.catch(() => undefined);
	try {
		return await Promise.race([prompt.question(''), cancelled]);
	} finally {
		prompt.close();
		process.stdout.write('\n');
	}
}

async function readStdin(): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
	return Buffer.concat(chunks)
		.toString('utf8')
		.replace(/\r?\n$/, '');
}

async function askTwice(): Promise<string> {
	if (!process.stdin.isTTY) {
		throw new SetPasswordError('Use --stdin when there is no terminal to ask in.', 'NO_TERMINAL');
	}
	const password = parseWith(NewPasswordSchema, await ask('New password: '));
	if ((await ask('Again: ')) !== password) {
		throw new SetPasswordError('Those two do not match. Nothing was changed.', 'MISMATCH');
	}
	return password;
}

async function setPassword(): Promise<void> {
	const { values } = parseArgs({
		options: {
			stdin: { type: 'boolean' },
			'disconnect-agents': { type: 'boolean', default: false },
			help: { type: 'boolean', short: 'h' },
		},
	});
	if (values.help) {
		console.log(usage);
		return;
	}
	const password = values.stdin
		? parseWith(NewPasswordSchema, await readStdin())
		: await askTwice();
	const disconnectAgents = values['disconnect-agents'];
	keepFilesPrivate(Config, Logger);
	const connection = openDatabase(Config.database);
	try {
		const { publicUrl } = Config.application;
		const access = new AccessService({ db: connection.db, publicUrl });
		await access.setPassword(password, { disconnectAgents });
	} finally {
		connection.close();
	}
	console.log(
		disconnectAgents
			? 'Password set. Every browser has been signed out, and every agent and app disconnected.'
			: 'Password set. Every browser has been signed out. Agents and apps are still connected.',
	);
}

try {
	await setPassword();
} catch (error) {
	console.error(error instanceof ServiceError ? error.userMessage : error);
	process.exitCode = 1;
}
