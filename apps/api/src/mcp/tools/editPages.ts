import { createPage, type Id } from '@chart/diagram';
import { z } from 'zod';
import { InvalidRequestError } from '../../utils/errors.ts';
import { ChartIdField } from '../fields.ts';
import { changeChart, defineTool, findPage, openChart } from '../tool.ts';

const name = z.string().trim().min(1).max(100);

export const EditPagesTool = defineTool({
	name: 'edit_pages',
	title: 'Add, rename or remove pages',
	description:
		'Changes the pages of a chart. Several pages suit an overview with a closer look at each part.',
	writes: true,
	destructive: true,
	input: z.object({
		chartId: ChartIdField,
		add: z.array(name).max(20).default([]).describe('Names of new pages, added at the end'),
		rename: z
			.array(z.object({ page: name, to: name }))
			.max(50)
			.default([]),
		remove: z.array(name).max(50).default([]).describe('Page ids or names'),
	}),
	run({ chartId, add, rename, remove }, context) {
		const before = openChart(context, chartId);
		const newNames = new Map<Id, string>(
			rename.map(({ page, to }) => [findPage(before, page).id, to]),
		);
		const removed = new Set(remove.map((page) => findPage(before, page).id));
		const { chart, saved } = changeChart(context, chartId, (document) => {
			const kept = document.pages
				.filter((page) => !removed.has(page.id))
				.map((page) => {
					const to = newNames.get(page.id);
					return to === undefined ? page : { ...page, name: to };
				});
			const pages = [...kept, ...add.map((each) => createPage({ name: each }))];
			if (pages.length === 0) {
				throw new InvalidRequestError('Last page removed', 'A chart needs at least one page.');
			}
			return { ...document, pages };
		});
		const pages = chart.document.pages.map((page) => `"${page.name}" (id ${page.id})`);
		return { text: [`Pages are now: ${pages.join(', ')}.`, ...saved].join(' ') };
	},
});
