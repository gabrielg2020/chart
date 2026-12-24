import type { ChartSummary } from '@chart/contract';
import { describe, expect, it } from 'vitest';
import { chooseCharts, listFolders } from './chartLists.ts';

function chart(
	title: string,
	folder: string | null,
	day: number,
	deletedDay?: number,
): ChartSummary {
	const date = (value: number): string => new Date(Date.UTC(2026, 0, value)).toISOString();
	return {
		id: title.replace(/\W/g, ''),
		title,
		folder,
		revision: 1,
		nodeCount: 1,
		edgeCount: 0,
		createdAt: date(1),
		updatedAt: date(day),
		deletedAt: deletedDay === undefined ? null : date(deletedDay),
		lastEditedBy: { kind: 'owner', name: 'You' },
		shared: false,
	};
}

const charts = [
	chart('Orders 10', 'Work', 3),
	chart('orders 9', 'Work', 5),
	chart('Café network', 'Home', 4),
	chart('Loose', null, 2),
];

const titles = (options: Partial<Parameters<typeof chooseCharts>[1]>): string[] =>
	chooseCharts(charts, { folder: null, query: '', order: 'edited', ...options }).map(
		({ title }) => title,
	);

describe('chooseCharts', () => {
	it('puts the latest edit first', () => {
		expect(titles({})).toEqual(['orders 9', 'Café network', 'Orders 10', 'Loose']);
	});

	it('sorts names as people do, with 9 before 10', () => {
		expect(titles({ order: 'name' })).toEqual(['Café network', 'Loose', 'orders 9', 'Orders 10']);
	});

	it('finds every word in any order, in the title or folder', () => {
		expect(titles({ query: ' work ORDERS ' })).toEqual(['orders 9', 'Orders 10']);
		expect(titles({ query: 'cafe' })).toEqual(['Café network']);
	});

	it('looks only inside the chosen folder', () => {
		expect(titles({ folder: 'Home' })).toEqual(['Café network']);
	});

	it('orders the bin by when charts were put there', () => {
		const binned = [chart('Old', null, 9, 10), chart('New', null, 1, 20)];
		const chosen = chooseCharts(binned, { folder: null, query: '', order: 'edited' });
		expect(chosen.map(({ title }) => title)).toEqual(['New', 'Old']);
	});
});

describe('listFolders', () => {
	it('counts charts and leaves out those in no folder', () => {
		expect(listFolders(charts)).toEqual([
			{ name: 'Home', count: 1 },
			{ name: 'Work', count: 2 },
		]);
	});
});
