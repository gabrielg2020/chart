import type { Chart } from '@chart/contract';
import type { Id, Page } from '@chart/diagram';
import { chartUrl, describeEnds } from '../services/agents/outline.ts';
import { checkPage } from '../services/agents/pageCheck.ts';
import type { PageEditResult } from '../services/agents/pageEdit.ts';
import { ServiceError } from '../utils/errors.ts';
import { countOf, type ToolAnswer, type ToolContext } from './tool.ts';

function describeAdded(page: Page, result: PageEditResult): string[] {
	const lines: string[] = [];
	if (result.shapeIds.length > 0) {
		const places = result.shapeIds.map((id) => {
			const node = page.nodes[id];
			if (!node) return id;
			const size = `${Math.round(node.width)}x${Math.round(node.height)}`;
			return `${id} at ${Math.round(node.x)},${Math.round(node.y)} size ${size}`;
		});
		lines.push(`Added ${countOf(result.shapeIds.length, 'shape')}: ${places.join('; ')}.`);
	}
	if (result.lineIds.length > 0) {
		const ends = result.lineIds.map((id) => {
			const edge = page.edges[id];
			return edge ? `${id}: ${describeEnds(edge)}` : id;
		});
		lines.push(`Added ${countOf(result.lineIds.length, 'line')}: ${ends.join('; ')}.`);
	}
	return lines;
}

/** What every tool that changes a page answers with: what happened, what looks wrong, and a picture. */
export async function describeResult(
	summary: string,
	chart: Chart,
	pageId: Id,
	context: ToolContext,
	options: { picture: boolean; result?: PageEditResult },
): Promise<ToolAnswer> {
	const page = chart.document.pages.find((each) => each.id === pageId) as Page;
	const problems = checkPage(page);
	const text = [
		summary,
		chartUrl(context.publicUrl, chart.id),
		...(options.result ? describeAdded(page, options.result) : []),
		...(problems.length > 0 ? ['Worth fixing:', ...problems] : []),
	].join('\n');
	if (!options.picture) return { text };
	try {
		return { text, picture: await context.drawPicture(page, { theme: 'light' }) };
	} catch (error) {
		if (!(error instanceof ServiceError)) throw error;
		// The change is saved by now, so an agent told that it failed would make it a second time.
		return {
			text: `${text}\nThat is saved, but there is no picture of it. ${error.userMessage} view_chart draws one.`,
		};
	}
}
