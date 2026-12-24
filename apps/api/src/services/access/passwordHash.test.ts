import { expect, it } from 'vitest';
import { DecoyHash, hashPassword, matchesPassword } from './passwordHash.ts';

const cheap = { memory: 64, passes: 1, parallelism: 1 };

it('uses Argon2id at full strength unless told otherwise, and says so in the hash', async () => {
	const hash = await hashPassword('correct horse battery');
	expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$[\w+/]{22}\$[\w+/]{43}$/);
	expect(await matchesPassword('correct horse battery', hash)).toBe(true);
	expect(await matchesPassword('correct horse batterz', hash)).toBe(false);
});

it('checks the decoy at the same cost as a real hash', async () => {
	const settings = (hash: string): string => hash.split('$').slice(0, 4).join('$');
	expect(settings(DecoyHash)).toBe(settings(await hashPassword('correct horse battery')));
	expect(await matchesPassword('', DecoyHash)).toBe(false);
});

it('salts each hash', async () => {
	expect(await hashPassword('the same password', cheap)).not.toBe(
		await hashPassword('the same password', cheap),
	);
});

it('accepts the same letters typed as different code points', async () => {
	const hash = await hashPassword('cafe\u0301 au lait please', cheap);
	expect(await matchesPassword('caf\u00e9 au lait please', hash)).toBe(true);
});

it.each(['', 'plain text', '$argon2id$v=19$m=64,t=1,p=1$$', '$scrypt$n=1$c2FsdA$aGFzaA'])(
	'matches nothing against %j',
	async (hash) => {
		expect(await matchesPassword('', hash)).toBe(false);
		expect(await matchesPassword('plain text', hash)).toBe(false);
	},
);
