import { Providers, searchShapes } from '@chart/catalogue';
import { z } from 'zod';
import { defineTool } from '../tool.ts';

export const SearchShapesTool = defineTool({
	name: 'search_shapes',
	title: 'Find shapes',
	description:
		'Finds shape ids by service, abbreviation or purpose, such as "lambda", "k8s", "object storage" or "public subnet". Send every search for a chart in one call. Covers AWS (aws.*), Google Cloud (gcp.*), other brands such as Cloudflare and GitHub (brand.*), and flowchart, table and container shapes (general.*).',
	writes: false,
	input: z.object({
		queries: z.array(z.string().trim().min(1).max(100)).min(1).max(40),
		provider: z.enum(Providers).optional(),
		limit: z.number().int().min(1).max(20).default(4).describe('Most results for each query'),
	}),
	run({ queries, provider, limit }) {
		const sections = queries.map((query) => {
			const options = { limit, wholeWords: true, ...(provider ? { provider } : {}) };
			const found = searchShapes(query, options);
			if (found.length === 0) return `${query}: nothing found, try a more general word`;
			const rows = found.map((shape) => {
				const container = shape.kind === 'container' ? ', container' : '';
				return `  ${shape.id} (${shape.name}, ${shape.category}${container})`;
			});
			return `${query}:\n${rows.join('\n')}`;
		});
		return { text: sections.join('\n') };
	},
});
