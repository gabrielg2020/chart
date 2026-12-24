import type { LayoutDirection } from '@chart/contract';
import {
	createEdge,
	createNode,
	createPage,
	type Id,
	nodeEndpoint,
	nodeRect,
	type Page,
	rectCentre,
} from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { runElk } from './elk.ts';
import { PageArranger } from './PageArranger.ts';

function pageOf(inside: Id[], outside: Id[], lines: [from: Id, to: Id][]): Page {
	const box = createNode({ id: 'box', shape: 'general.container', text: 'At the same time' });
	const steps = [
		...inside.map((id) => createNode({ id, shape: 'general.process', text: id, parentId: 'box' })),
		...outside.map((id) => createNode({ id, shape: 'general.process', text: id })),
	];
	return createPage({
		nodes: Object.fromEntries([box, ...steps].map((node) => [node.id, node])),
		edges: Object.fromEntries(
			lines.map(([from, to]) => {
				const id = `${from}-${to}`;
				const ends = { source: nodeEndpoint(from), target: nodeEndpoint(to) };
				return [id, createEdge({ id, ...ends })];
			}),
		),
	});
}

function arrangeApart(page: Page, direction: LayoutDirection): Promise<Page> {
	const how = { direction, spacing: 'normal', order: 'free', containers: 'apart' } as const;
	return new PageArranger(page, how, runElk).arrange();
}

function rowsAndColumns(page: Page, ids: Id[]): { rows: number; columns: number } {
	const centres = ids.flatMap((id) => {
		const node = page.nodes[id];
		return node ? [rectCentre(nodeRect(node))] : [];
	});
	return {
		rows: new Set(centres.map(({ y }) => Math.round(y))).size,
		columns: new Set(centres.map(({ x }) => Math.round(x))).size,
	};
}

describe('PageArranger, with containers arranged by themselves', () => {
	it.each([
		['right', { rows: 3, columns: 1 }],
		['down', { rows: 1, columns: 3 }],
	] as const)(
		'puts steps with one source side by side when the page runs %s',
		async (direction, expected) => {
			const steps = ['a', 'b', 'c'];
			const page = pageOf(
				steps,
				['start'],
				steps.map((id) => ['start', id]),
			);
			expect(rowsAndColumns(await arrangeApart(page, direction), steps)).toEqual(expected);
		},
	);

	it('does the same for steps that only lead to one shape', async () => {
		const steps = ['a', 'b', 'c'];
		const page = pageOf(
			steps,
			['end'],
			steps.map((id) => [id, 'end']),
		);
		expect(rowsAndColumns(await arrangeApart(page, 'down'), steps)).toEqual({
			rows: 1,
			columns: 3,
		});
	});

	it('keeps many shapes with one source in rows, which take less room', async () => {
		const steps = Array.from({ length: 12 }, (_, index) => `step-${index}`);
		const page = pageOf(
			steps,
			['start'],
			steps.map((id) => ['start', id]),
		);
		const { rows, columns } = rowsAndColumns(await arrangeApart(page, 'right'), steps);
		expect(rows).toBeGreaterThan(1);
		expect(columns).toBeGreaterThan(1);
	});

	it('does not take a step before a shape and one after it for the same step', async () => {
		const others = ['b', 'c', 'd'];
		const page = pageOf(
			['a', ...others],
			['middle'],
			[['a', 'middle'], ...others.map((id): [Id, Id] => ['middle', id])],
		);
		const arranged = await arrangeApart(page, 'down');
		expect(rowsAndColumns(arranged, others)).toEqual({ rows: 1, columns: 3 });
		expect(rowsAndColumns(arranged, ['a', 'b']).rows).toBe(2);
	});
});
