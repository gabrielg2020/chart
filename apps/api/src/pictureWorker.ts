import { setImmediate as nextTurn } from 'node:timers/promises';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { parentPort, workerData } from 'node:worker_threads';
import { answerJob, type PictureJob } from './services/pictures/job.ts';
import type { AssetPaths } from './services/render.ts';

setFlagsFromString('--expose-gc');
const collectGarbage = runInNewContext('gc') as () => void;

const port = parentPort;
if (!port) throw new TypeError('This file only runs as a worker');

port.on('message', async (job: PictureJob) => {
	const answer = await answerJob(job, workerData as AssetPaths);
	// The garbage collector cannot see that a finished drawing holds up to 320 MB, and it is only let
	// go in the next turn. Answering first would bring the next job, and they would pile up.
	collectGarbage();
	await nextTurn();
	port.postMessage(answer, answer.ok ? [answer.body.buffer] : []);
});
