import { z } from 'zod';
import { defineTool } from '../tool.ts';

const mostListed = 100;

export const ListChartsTool = defineTool({
	name: 'list_charts',
	title: 'List charts',
	description:
		'Lists charts, most recently changed first, with their ids and folders. Also says which version of Chart is running.',
	writes: false,
	input: z.object({
		query: z.string().max(200).optional().describe('Part of a title'),
		folder: z.string().max(100).optional(),
	}),
	run({ query, folder }, { charts, version }) {
		const running = `Chart ${version} is running.`;
		const found = charts.list({
			...(query === undefined ? {} : { query }),
			...(folder === undefined ? {} : { folder }),
		});
		if (found.length === 0) return { text: `No charts match.\n${running}` };
		const rows = found.slice(0, mostListed).map((chart) => {
			const place = chart.folder ? ` | folder ${JSON.stringify(chart.folder)}` : '';
			return `${chart.id} | ${JSON.stringify(chart.title)}${place} | ${chart.nodeCount} shapes, ${chart.edgeCount} lines | changed ${chart.updatedAt}`;
		});
		const extra = found.length - rows.length;
		if (extra > 0) rows.push(`And ${extra} more. Narrow it down with query or folder.`);
		return { text: [...rows, running].join('\n') };
	},
});
