import {
	createDocument,
	createEdge,
	createNode,
	createPage,
	nodeEndpoint,
	type Page,
} from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { pagesChangedByAgent } from './agentPages.ts';
import { elementCentre, findElements } from './findElements.ts';
import { parseRecent, RecentShapeLimit, withRecent } from './recentShapes.ts';
import { sharedValue } from './sharedValue.ts';

describe('sharedValue', () => {
	it('gives the value when everything agrees, including when nobody has set one', () => {
		const items: { size?: number }[] = [{ size: 3 }, { size: 3 }];
		expect(sharedValue(items, (item) => item.size)).toEqual({ mixed: false, value: 3 });
		expect(sharedValue([{}, {}] as typeof items, (item) => item.size)).toEqual({
			mixed: false,
			value: undefined,
		});
	});

	it('counts a set value and a missing one as mixed', () => {
		const items: { size?: number }[] = [{ size: 3 }, {}];
		expect(sharedValue(items, (item) => item.size)).toEqual({ mixed: true });
	});
});

describe('recent shapes', () => {
	it('moves a shape used again to the front without repeating it', () => {
		expect(withRecent(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
	});

	it('forgets the oldest past the limit', () => {
		const full = Array.from({ length: RecentShapeLimit }, (_, index) => `shape-${index}`);
		const next = withRecent(full, 'new');
		expect(next).toHaveLength(RecentShapeLimit);
		expect(next).not.toContain(full.at(-1));
	});

	it('survives broken storage and shapes that no longer exist', () => {
		expect(parseRecent('{nope')).toEqual([]);
		expect(parseRecent('"general.rectangle"')).toEqual([]);
		expect(parseRecent('["general.rectangle", "gone.shape", 4]')).toEqual(['general.rectangle']);
	});
});

function samplePage(): Page {
	return createPage({
		id: 'one',
		nodes: {
			low: createNode({ id: 'low', shape: 'general.rectangle', text: 'Orders\nservice', y: 400 }),
			high: createNode({
				id: 'high',
				shape: 'general.rectangle',
				text: 'Café',
				notes: 'Owned by the orders team',
			}),
			tagged: createNode({
				id: 'tagged',
				shape: 'general.rectangle',
				text: 'Bucket',
				x: 300,
				properties: { ARN: 'arn:aws:s3:::uploads' },
			}),
		},
		edges: {
			line: createEdge({
				id: 'line',
				source: nodeEndpoint('high'),
				target: nodeEndpoint('low'),
				text: 'places orders',
			}),
		},
	});
}

describe('findElements', () => {
	it('finds shapes and lines from top to bottom, across line breaks and in notes', () => {
		const document = createDocument([samplePage()]);
		expect(findElements(document, 'ORDERS').map((found) => found.id)).toEqual([
			'high',
			'line',
			'low',
		]);
		expect(findElements(document, 'orders service').map((found) => found.id)).toEqual(['low']);
	});

	it('ignores accents and looks in properties by name and value', () => {
		const document = createDocument([samplePage()]);
		expect(findElements(document, 'cafe')).toHaveLength(1);
		expect(findElements(document, 'arn')[0]).toMatchObject({ id: 'tagged', foundIn: 'property' });
		expect(findElements(document, 'uploads')[0]?.excerpt).toBe('ARN: arn:aws:s3:::uploads');
	});

	it('starts with the open page and finds nothing for an empty search', () => {
		const other = createPage({
			id: 'two',
			nodes: { far: createNode({ id: 'far', shape: 'general.rectangle', text: 'Orders' }) },
		});
		const document = createDocument([samplePage(), other]);
		expect(findElements(document, 'orders', 'two')[0]?.id).toBe('far');
		expect(findElements(document, '   ')).toEqual([]);
	});

	it('knows the middle of a line between two shapes', () => {
		const page = samplePage();
		const high = elementCentre(page, 'high');
		const low = elementCentre(page, 'low');
		expect(elementCentre(page, 'line')?.y).toBe(((high?.y ?? 0) + (low?.y ?? 0)) / 2);
		expect(elementCentre(page, 'missing')).toBeNull();
	});
});

describe('pagesChangedByAgent', () => {
	const activity = { actor: { kind: 'agent' as const, name: 'Claude' }, count: 1, at: 1 };
	const open = createPage({ id: 'open' });
	const other = createPage({ id: 'other' });
	const before = { agentActivity: null, document: createDocument([open, other]) };

	it('names changed and added pages, but not the open one', () => {
		const document = createDocument([
			{ ...open, name: 'New' },
			{ ...other, name: 'New' },
			createPage({ id: 'added' }),
		]);
		const next = { agentActivity: activity, document, pageId: 'open' };
		expect(pagesChangedByAgent(before, next)).toEqual(['other', 'added']);
	});

	it('ignores changes the owner made', () => {
		const document = createDocument([open, { ...other, name: 'Mine' }]);
		const settled = { ...before, agentActivity: activity };
		expect(
			pagesChangedByAgent(settled, { agentActivity: activity, document, pageId: 'open' }),
		).toEqual([]);
	});
});
