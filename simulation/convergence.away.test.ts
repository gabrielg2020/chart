import { expect, it } from 'vitest';
import { problemsBySeed } from './seeds.ts';
import { runSession, type SessionOptions } from './session.ts';

const usualRuns = 12;

const cases: Record<string, Partial<SessionOptions>> = {
	'people work offline': { offline: 0.03, renames: 0.02 },
	'people work offline and the server refuses some of it': { offline: 0.03, refusals: 0.05 },
	'people leave the chart and come back': {
		leaves: 0.05,
		offline: 0.02,
		network: { lostRequests: 0.1, lostAnswers: 0.1 },
	},
};

it.each(Object.entries(cases))('nothing is lost when %s', async (_, how) => {
	expect(await problemsBySeed(usualRuns, (seed) => runSession(seed, how))).toEqual([]);
});

it('nothing is lost when more is changed offline than fits in one batch', async () => {
	const how = { offline: 0.05, crowd: 400, refusals: 0.01 };
	expect(await problemsBySeed(3, (seed) => runSession(seed, how))).toEqual([]);
});
