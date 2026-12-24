import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled.js';
import { LayoutError } from './errors.ts';

/** ELK's own errors drag along a line of its minified source, so only their first words are kept. */
const longestProblem = 300;

const elk = new ELK();

/** Works without a pause, for minutes when the graph is large, so only for a thread of its own. */
export async function runElk(graph: ElkNode): Promise<ElkNode> {
	try {
		return await elk.layout(graph);
	} catch (error) {
		const problem = error instanceof Error ? error.message : String(error);
		throw new LayoutError(`ELK could not arrange the page: ${problem.slice(0, longestProblem)}`);
	}
}
