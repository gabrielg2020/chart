import { parentPort } from 'node:worker_threads';
import { answerJob, type LayoutJob } from './services/layout/job.ts';

const port = parentPort;
if (!port) throw new TypeError('This file only runs as a worker');

port.on('message', async (job: LayoutJob) => {
	port.postMessage(await answerJob(job));
});
