import { z } from 'zod';
import { ChartIdField } from '../fields.ts';
import { defineTool, openChart } from '../tool.ts';

const mostListed = 30;

export const ListVersionsTool = defineTool({
	name: 'list_versions',
	title: 'List earlier versions',
	description:
		'Lists saved versions of a chart, newest first. One is saved by itself before an agent starts editing.',
	writes: false,
	input: z.object({ chartId: ChartIdField }),
	run({ chartId }, { charts }) {
		openChart({ charts }, chartId);
		const versions = charts.listVersions(chartId).slice(0, mostListed);
		if (versions.length === 0) return { text: 'No earlier versions are saved.' };
		const rows = versions.map((version) => {
			const name = version.name ? JSON.stringify(version.name) : version.reason;
			return `${version.id} | ${name} | ${version.createdAt} | ${version.nodeCount} shapes, ${version.edgeCount} lines`;
		});
		return { text: rows.join('\n') };
	},
});
