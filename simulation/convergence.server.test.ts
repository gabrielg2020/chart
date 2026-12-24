import { expect, it } from 'vitest';
import { problemsBySeed } from './seeds.ts';
import { runSession, type SessionOptions } from './session.ts';

const usualRuns = 12;

const cases: Record<string, Partial<SessionOptions>> = {
	'the server restarts': { restarts: 0.03 },
	'the server goes back to an older copy': { goesBack: 0.02, dropped: 0.02 },
	'the server refuses some changes': { refusals: 0.04, dropped: 0.02 },
	'the chart spends time in the bin': { binned: 0.02, dropped: 0.03, reconnectsAtEnd: true },
	'everything happens at once': {
		network: { lostRequests: 0.05, lostAnswers: 0.05, failedFetches: 0.1 },
		dropped: 0.03,
		restarts: 0.01,
		goesBack: 0.01,
		refusals: 0.02,
		renames: 0.02,
		leaves: 0.02,
		reconnectsAtEnd: true,
	},
};

it.each(Object.entries(cases))('everybody ends up with the same chart when %s', async (_, how) => {
	expect(await problemsBySeed(usualRuns, (seed) => runSession(seed, how))).toEqual([]);
});
