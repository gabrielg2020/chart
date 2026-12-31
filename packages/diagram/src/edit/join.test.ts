import { describe, expect, it } from 'vitest';
import { nodeEndpoint } from '../model/create.ts';
import type { ChartEdge, Page } from '../model/schema.ts';
import { routePage } from '../routing/routePage.ts';
import { box, line, pageOf } from '../routing/testing.ts';
import { joinAt } from './join.ts';

const nodes = [box('q', 300, 100), box('a', 600, 0), box('b', 600, 100), box('c', 600, 200)];

function join(
	page: Page,
	offset: number | null,
	other = nodeEndpoint('c'),
): ReturnType<typeof joinAt> {
	return joinAt(page, routePage(page), nodeEndpoint('q', 'right', offset), other);
}

function edgeIn(page: Page, id: string): ChartEdge {
	return page.edges[id] as ChartEdge;
}

describe('joinAt', () => {
	const page = pageOf(nodes, [line('ahead', 'q', 'b')]);

	it('puts both ends in the middle of the side', () => {
		const { endpoint, apply } = join(page, null);
		expect(endpoint).toEqual(nodeEndpoint('q', 'right', 0.5));
		expect(edgeIn(apply(page), 'ahead').source).toEqual(endpoint);
		expect(edgeIn(apply(page), 'ahead').target).toEqual(nodeEndpoint('b'));
	});

	it('joins a line that arrives as well', () => {
		const arriving = pageOf(nodes, [line('back', 'b', 'q')]);
		const { endpoint, apply } = join(arriving, null);
		expect(edgeIn(apply(arriving), 'back').target).toEqual(endpoint);
	});

	it('takes over a place away from the middle', () => {
		const fixed = line('fixed', 'q', 'a', { source: nodeEndpoint('q', 'right', 0.2) });
		const { endpoint } = join(pageOf(nodes, [fixed]), 0.26);
		expect(endpoint).toEqual(nodeEndpoint('q', 'right', 0.2));
	});

	it('leaves everything alone when nothing ends nearby', () => {
		const { endpoint, apply } = join(page, 0.9);
		expect(endpoint).toEqual(nodeEndpoint('q', 'right', 0.9));
		expect(apply(page)).toBe(page);
	});

	it('leaves lines between the same two shapes apart', () => {
		expect(join(page, null, nodeEndpoint('b')).endpoint).toEqual(nodeEndpoint('q', 'right'));
	});

	it('does not join a locked line that would stay behind', () => {
		const locked = pageOf(nodes, [line('ahead', 'q', 'b', { locked: true })]);
		expect(join(locked, null).endpoint).toEqual(nodeEndpoint('q', 'right'));
	});

	it('does nothing for an end that is not on a side', () => {
		const loose = { type: 'point', x: 1, y: 2 } as const;
		expect(joinAt(page, routePage(page), loose, null).endpoint).toBe(loose);
		expect(joinAt(page, routePage(page), nodeEndpoint('q'), null).endpoint).toEqual(
			nodeEndpoint('q'),
		);
	});
});
