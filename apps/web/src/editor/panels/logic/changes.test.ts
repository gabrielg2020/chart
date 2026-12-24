import { getShape, type ShapeDefinition } from '@chart/catalogue';
import type { Version } from '@chart/contract';
import {
	createDocument,
	createEdge,
	createNode,
	createPage,
	nodeEndpoint,
	type Page,
} from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { applyLayout } from './applyLayout.ts';
import { colourName, parseHexColour } from './colours.ts';
import { describeVersion } from './describeVersion.ts';
import { defaultColour, lookOfNode } from './elementLook.ts';
import { parseLink } from './links.ts';
import { describeNamesakes } from './namesakes.ts';
import {
	addPage,
	duplicatePage,
	movePage,
	nextPageName,
	removePage,
	renamePage,
	restorePage,
} from './pageChanges.ts';
import { parseNumber } from './parseNumber.ts';
import { acceptsVerticalAlignment } from './shapeAbilities.ts';

function linkedPage(): Page {
	return createPage({
		id: 'one',
		name: 'Network',
		nodes: {
			frame: createNode({ id: 'frame', shape: 'general.container' }),
			a: createNode({ id: 'a', shape: 'general.rectangle', parentId: 'frame', groupId: 'g' }),
			b: createNode({ id: 'b', shape: 'general.rectangle', groupId: 'g' }),
		},
		edges: {
			line: createEdge({ id: 'line', source: nodeEndpoint('a'), target: nodeEndpoint('b') }),
		},
	});
}

describe('page changes', () => {
	const document = createDocument([linkedPage(), createPage({ id: 'two', name: 'Page 3' })]);
	const names = (pages: Page[]): string[] => pages.map((page) => page.name);

	it('gives a new page a name nobody is using', () => {
		expect(nextPageName(document)).toBe('Page 4');
		expect(names(addPage(document, 'new').pages)).toEqual(['Network', 'Page 3', 'Page 4']);
	});

	it('copies a page under new ids that still point at each other', () => {
		const copy = duplicatePage(document, 'one', 'copy').pages[1] as Page;
		const [edge] = Object.values(copy.edges);
		const nodes = Object.values(copy.nodes);
		const inside = nodes.find((node) => node.parentId !== null);
		expect(copy.name).toBe('Network copy');
		expect(Object.keys(copy.nodes)).not.toContain('a');
		expect(copy.nodes[inside?.parentId ?? '']?.shape).toBe('general.container');
		expect(edge?.source).toMatchObject({ nodeId: inside?.id });
		expect(new Set(nodes.map((node) => node.groupId)).size).toBe(2);
		expect(nodes.every((node) => copy.nodes[node.id] === node)).toBe(true);
	});

	it('refuses an empty name and to remove the only page', () => {
		expect(renamePage(document, 'two', '  ')).toBe(document);
		const single = createDocument([linkedPage()]);
		expect(removePage(single, 'one')).toBe(single);
	});

	it('moves a page to the place it was dropped, and no further than the ends', () => {
		const three = addPage(document, 'three');
		expect(movePage(three, 'one', 1).pages.map((page) => page.id)).toEqual(['two', 'one', 'three']);
		expect(movePage(three, 'one', 9).pages.map((page) => page.id)).toEqual(['two', 'three', 'one']);
		expect(movePage(three, 'one', -1)).toBe(three);
	});

	it('puts a deleted page back where it was, once', () => {
		const [first] = document.pages as [Page];
		const restored = restorePage(removePage(document, 'one'), first, 0);
		expect(restored.pages[0]).toBe(first);
		expect(restorePage(restored, first, 0)).toBe(restored);
	});
});

describe('applyLayout', () => {
	it('takes positions and keeps everything that changed meanwhile', () => {
		const before = linkedPage();
		const tidied: Page = {
			...before,
			nodes: {
				...before.nodes,
				a: { ...(before.nodes.a as Page['nodes'][string]), x: 500, text: 'old' },
			},
			edges: {
				line: { ...(before.edges.line as Page['edges'][string]), waypoints: [{ x: 1, y: 2 }] },
			},
		};
		const now: Page = {
			...before,
			nodes: {
				...before.nodes,
				a: { ...(before.nodes.a as Page['nodes'][string]), text: 'new' },
				late: createNode({ id: 'late', shape: 'general.rectangle' }),
			},
		};
		const next = applyLayout(now, tidied);
		expect(next.nodes.a).toMatchObject({ x: 500, text: 'new' });
		expect(next.nodes.late).toBe(now.nodes.late);
		expect(next.edges.line?.waypoints).toEqual([{ x: 1, y: 2 }]);
	});

	it('leaves a line alone when it was joined to something else meanwhile', () => {
		const before = linkedPage();
		const line = before.edges.line as Page['edges'][string];
		const now = { ...before, edges: { line: { ...line, target: nodeEndpoint('frame') } } };
		const tidied = { ...before, edges: { line: { ...line, waypoints: [{ x: 1, y: 2 }] } } };
		expect(applyLayout(now, tidied).edges.line).toBe(now.edges.line);
	});
});

describe('describeNamesakes', () => {
	const shape = (id: string, name: string, category: string): ShapeDefinition => ({
		...getShape('general.rectangle'),
		id,
		name,
		category,
		provider: id.startsWith('aws') ? 'aws' : 'gcp',
	});

	it('says whose each one is, or which category when they share that too', () => {
		const descriptions = describeNamesakes([
			shape('aws.region', 'Region', 'Groups'),
			shape('gcp.region', 'region', 'Zones'),
			shape('aws.scaling', 'EC2 Auto Scaling', 'Compute'),
			shape('aws.scaling-icon', 'EC2 Auto Scaling', 'Compute details'),
			shape('aws.lambda', 'Lambda', 'Compute'),
		]);
		expect(Object.fromEntries(descriptions)).toEqual({
			'aws.region': 'AWS',
			'gcp.region': 'Google Cloud',
			'aws.scaling': 'Compute',
			'aws.scaling-icon': 'Compute details',
		});
	});
});

describe('describeVersion', () => {
	const version = (fields: Partial<Version>): Version => ({
		id: 'v',
		name: null,
		reason: 'periodic',
		revision: 1,
		createdAt: '2026-01-01T00:00:00.000Z',
		actor: { kind: 'owner', name: 'You' },
		nodeCount: 1,
		edgeCount: 0,
		...fields,
	});
	const claude = { kind: 'agent' as const, name: 'Claude' };

	it('names the agent that came after', () => {
		const before = version({ reason: 'before-agent' });
		expect(describeVersion(before, version({ actor: claude }), undefined)).toBe(
			'Before Claude edited',
		);
		expect(describeVersion(before, undefined, claude)).toBe('Before Claude edited');
		expect(describeVersion(before, undefined, undefined)).toBe('Before an agent edited');
	});

	it('prefers the name it was given', () => {
		expect(describeVersion(version({ name: 'Launch', reason: 'manual' }), undefined, claude)).toBe(
			'Launch',
		);
	});
});

describe('defaultColour', () => {
	it('is what the shape goes back to, whatever it has now', () => {
		const plain = createNode({ id: 'a', shape: 'aws.private-subnet' });
		const painted = { ...plain, style: { fill: 'red', stroke: 'none' } as const };
		const { fill, stroke } = lookOfNode(plain, 'light');
		expect(defaultColour(painted, 'fill', 'light')).toBe(fill);
		expect(defaultColour(painted, 'stroke', 'light')).not.toBe('none');
		expect(defaultColour(plain, 'stroke', 'light')).toBe(stroke);
		expect(defaultColour(createNode({ shape: 'aws.lambda' }), 'fill', 'dark')).toBe('none');
	});
});

describe('acceptsVerticalAlignment', () => {
	const accepts = (shape: string): boolean => acceptsVerticalAlignment(createNode({ shape }));

	it('leaves out what has only one place for its text', () => {
		expect(accepts('general.rectangle')).toBe(true);
		expect(accepts('aws.vpc')).toBe(false);
		expect(accepts('aws.lambda')).toBe(false);
	});
});

describe('what people type', () => {
	it('reads numbers, sums and units', () => {
		expect(parseNumber(' 12.5 ')).toBe(12.5);
		expect(parseNumber('120+40')).toBe(160);
		expect(parseNumber('-10 - 5')).toBe(-15);
		expect(parseNumber('300/2px')).toBe(150);
		expect(parseNumber('1,5')).toBe(1.5);
		expect(parseNumber('5/0')).toBeNull();
		expect(parseNumber('wide')).toBeNull();
	});

	it('reads colours with or without the hash', () => {
		expect(parseHexColour('1A2B3C')).toBe('#1a2b3c');
		expect(parseHexColour('#fa0')).toBe('#ffaa00');
		expect(parseHexColour('red')).toBeNull();
		expect(colourName('#FFFFFF')).toBe('White');
	});

	it('fills in the start of a link and refuses what cannot be one', () => {
		expect(parseLink('example.com/runbook')).toBe('https://example.com/runbook');
		expect(parseLink('ops@example.com')).toBe('mailto:ops@example.com');
		expect(parseLink('  ')).toBeNull();
		expect(parseLink('javascript:alert(1)')).toBeUndefined();
		expect(parseLink('runbook')).toBeUndefined();
	});
});
