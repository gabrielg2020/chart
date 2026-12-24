import { expect, it } from 'vitest';
import { problemsBySeed } from './seeds.ts';
import { runSession, type SessionOptions } from './session.ts';

const usualRuns = 12;

const cases: Record<string, Partial<SessionOptions>> = {
	'nothing goes wrong': {},
	'connections drop': { dropped: 0.05 },
	'an agent does most of it while fetches fail': {
		dropped: 0.05,
		agentEdits: 0.9,
		network: { failedFetches: 0.3 },
	},
	'requests are lost': { dropped: 0.03, network: { lostRequests: 0.1 } },
	'answers are lost': { dropped: 0.03, network: { lostAnswers: 0.1 } },
	'everything is unreliable': {
		dropped: 0.03,
		network: { lostRequests: 0.05, lostAnswers: 0.05, failedFetches: 0.1, mixesUpEvents: true },
		reconnectsAtEnd: true,
	},
};

it.each(Object.entries(cases))('everybody ends up with the same chart when %s', async (_, how) => {
	expect(await problemsBySeed(usualRuns, (seed) => runSession(seed, how))).toEqual([]);
});
