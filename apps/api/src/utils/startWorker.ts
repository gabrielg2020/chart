import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker, type WorkerOptions } from 'node:worker_threads';

const isBundled = !import.meta.url.endsWith('.ts');

/**
 * Starts a file of `src` as a thread: `dist/<name>.js` beside the bundle, which the build script has
 * to list, or the source, which Node can only run through tsx.
 */
export function startWorker(name: string, options: WorkerOptions): Worker {
	if (isBundled) return new Worker(new URL(`./${name}.js`, import.meta.url), options);
	const tsx = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
	return new Worker(new URL(`../${name}.ts`, import.meta.url), {
		...options,
		execArgv: ['--import', tsx],
	});
}
