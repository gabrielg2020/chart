import type { ChartEvent } from '@chart/contract';
import {
	applyOperations,
	createDocument,
	createEdge,
	createNode,
	createPage,
	diffDocuments,
	type Id,
	Limits,
	newId,
	nodeEndpoint,
	type Operation,
} from '@chart/diagram';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	Agent,
	createLargeDocument,
	createTestServices,
	firstPage,
	OtherAgent,
	shapeTexts,
	type TestServices,
	withShape,
} from '../testing/fixtures.ts';
import { ServiceError } from '../utils/errors.ts';
import { ChartService, Owner } from './charts.ts';

let services: TestServices;
let charts: ChartService;

beforeEach(() => {
	services = createTestServices();
	charts = services.charts;
});

afterEach(() => services.connection.close());

function createChart(title = 'Checkout'): Id {
	return charts.create({ title, folder: null }, Owner).id;
}

function addShape(id: Id, text: string, actor = Owner): number {
	return charts.edit(id, actor, (document) => withShape(document, text)).revision;
}

function codeOf(work: () => unknown): string | undefined {
	try {
		work();
	} catch (error) {
		if (error instanceof ServiceError) return error.code;
		throw error;
	}
	return undefined;
}

function putNode(id: Id, fields: Parameters<typeof createNode>[0]): Operation {
	return {
		type: 'putNode',
		pageId: firstPage(charts.get(id).document).id,
		node: createNode(fields),
	};
}

describe('apply', () => {
	it('saves a change, counts it, and says who made it', () => {
		const id = createChart();
		const node = putNode(id, { shape: 'general.rectangle', text: 'API' });
		expect(charts.apply(id, 'batch-1', [node], Agent)).toEqual({ revision: 1 });

		const chart = new ChartService({ db: services.connection.db, publicUrl: '' }).get(id);
		expect(shapeTexts(chart.document)).toEqual(['API']);
		expect(chart).toMatchObject({ revision: 1, nodeCount: 1, edgeCount: 0, lastEditedBy: Agent });
	});

	it('gives a repeated batch its first answer, and neither applies nor announces it again', () => {
		const id = createChart();
		const events: ChartEvent[] = [];
		charts.subscribe(id, (event) => events.push(event));
		const first = [putNode(id, { shape: 'general.rectangle', text: 'one' })];
		charts.apply(id, 'batch-1', first, Owner);
		charts.apply(id, 'batch-2', [putNode(id, { shape: 'general.rectangle' })], Owner);
		expect(charts.apply(id, 'batch-1', first, Owner)).toEqual({ revision: 1 });
		expect(charts.get(id).revision).toBe(2);
		expect(events).toHaveLength(2);
	});

	it('still answers a repeated batch once the chart is in the bin', () => {
		const id = createChart();
		const operations = [putNode(id, { shape: 'general.rectangle' })];
		charts.apply(id, 'batch-1', operations, Owner);
		charts.moveToBin(id);
		expect(charts.apply(id, 'batch-1', operations, Owner)).toEqual({ revision: 1 });
		expect(codeOf(() => charts.apply(id, 'batch-2', operations, Owner))).toBe('CHART_IN_BIN');
	});

	it('keeps the same batch id apart on two charts', () => {
		const [one, two] = [createChart('One'), createChart('Two')];
		charts.apply(one, 'batch', [putNode(one, { shape: 'general.rectangle' })], Owner);
		charts.apply(one, 'other', [putNode(one, { shape: 'general.rectangle' })], Owner);
		expect(
			charts.apply(two, 'batch', [putNode(two, { shape: 'general.rectangle' })], Owner),
		).toEqual({ revision: 1 });
	});

	it('sends everyone watching the same changes in order, so both end up with the same chart', () => {
		const id = createChart();
		const start = charts.get(id).document;
		const watchers: ChartEvent[][] = [[], []];
		for (const events of watchers) charts.subscribe(id, (event) => events.push(event));
		addShape(id, 'one');
		addShape(id, 'two', Agent);
		charts.edit(id, Owner, (document) => createDocument([firstPage(document), createPage()]));

		const [first, second] = watchers;
		expect(first).toEqual(second);
		expect(first?.map((event) => event.type === 'operations' && event.revision)).toEqual([1, 2, 3]);
		const replayed = (first ?? []).reduce(
			(document, event) =>
				event.type === 'operations' ? applyOperations(document, event.operations) : document,
			start,
		);
		expect(replayed).toEqual(charts.get(id).document);
	});

	it('stops telling someone who has left, and carries on when a listener breaks', () => {
		const id = createChart();
		const heard: number[] = [];
		charts.subscribe(id, () => {
			throw new Error('broken');
		});
		const leave = charts.subscribe(id, () => heard.push(1));
		addShape(id, 'one');
		leave();
		addShape(id, 'two');
		expect(heard).toHaveLength(1);
		expect(charts.countSubscribers(id)).toBe(1);
	});

	it.each<[string, (id: Id) => Operation[], string]>([
		[
			'too many operations at once',
			(id) => Array(Limits.operationsPerBatch + 1).fill(putNode(id, { shape: 'x' })),
			'TOO_MANY_OPERATIONS',
		],
		[
			'more shapes than a page can hold',
			(id) =>
				Array.from({ length: Limits.nodesPerPage + 1 }, () => ({
					...putNode(id, { shape: 'general.rectangle' }),
				})),
			'CHART_TOO_LARGE',
		],
		[
			'more pages than a chart can hold',
			() =>
				Array.from({ length: Limits.pages }, () => ({
					type: 'putPage',
					page: createPage(),
					index: 0,
				})),
			'CHART_TOO_LARGE',
		],
		[
			'more properties than a shape can hold',
			(id) => [
				putNode(id, {
					shape: 'general.rectangle',
					properties: Object.fromEntries(
						Array.from({ length: Limits.properties + 1 }, (_, index) => [`key ${index}`, '']),
					),
				}),
			],
			'CHART_TOO_LARGE',
		],
		[
			'a shape that is out of reach',
			(id) => [putNode(id, { shape: 'general.rectangle', x: 1e9 })],
			'INVALID_OPERATIONS',
		],
		[
			'a page whose shapes are filed under the wrong ids',
			() => [
				{
					type: 'putPage',
					page: createPage({ nodes: { wrong: createNode({ shape: 'general.rectangle' }) } }),
					index: 0,
				},
			],
			'INVALID_DOCUMENT',
		],
		[
			'a line to an id every object seems to have',
			(id) => [
				{
					type: 'putEdge',
					pageId: firstPage(charts.get(id).document).id,
					edge: createEdge({
						source: nodeEndpoint('constructor'),
						target: { type: 'point', x: 0, y: 0 },
					}),
				},
			],
			'INVALID_OPERATIONS',
		],
	])('refuses %s, and changes nothing', (_name, operations, code) => {
		const id = createChart();
		const before = charts.get(id);
		expect(codeOf(() => charts.apply(id, newId(), operations(id), Owner))).toBe(code);
		expect(charts.get(id)).toEqual(before);
		expect(charts.listVersions(id)).toEqual([]);
	});

	it('refuses small changes that together outgrow a shape', () => {
		const id = createChart();
		const node = putNode(id, { shape: 'general.rectangle' });
		if (node.type !== 'putNode') throw new TypeError('Not a shape');
		charts.apply(id, 'shape', [node], Owner);
		const addProperties = (from: number): Operation => ({
			type: 'patchNode',
			pageId: node.pageId,
			id: node.node.id,
			patch: {
				properties: Object.fromEntries(
					Array.from({ length: 30 }, (_, index) => [`key ${from + index}`, '']),
				),
			},
		});
		charts.apply(id, 'first', [addProperties(0)], Owner);
		expect(codeOf(() => charts.apply(id, 'second', [addProperties(30)], Owner))).toBe(
			'CHART_TOO_LARGE',
		);
	});

	it('refuses a chart that does not exist', () => {
		expect(codeOf(() => charts.apply('nothing', newId(), [], Owner))).toBe('CHART_NOT_FOUND');
	});
});

describe('edit', () => {
	it('makes no revision when nothing changes', () => {
		const id = createChart();
		expect(charts.edit(id, Agent, (document) => structuredClone(document)).revision).toBe(0);
		expect(charts.listVersions(id)).toEqual([]);
	});

	it('allows a change with more parts than one batch from a browser may have', () => {
		const page = firstPage(createLargeDocument(1_500));
		const full = createDocument(
			Array.from({ length: 4 }, (_, index) => ({ ...page, id: `page-${index}` })),
		);
		const { id } = charts.create({ title: 'Large', folder: null, document: full }, Owner);
		const emptied = charts.edit(id, Agent, (document) => ({
			...document,
			pages: document.pages.map((each) => ({ ...each, nodes: {}, edges: {} })),
		}));
		expect(diffDocuments(emptied.document, full).length).toBeGreaterThan(Limits.operationsPerBatch);
		expect(emptied.nodeCount).toBe(0);
	});
});

describe('automatic versions', () => {
	const reasons = (id: Id): string[] => charts.listVersions(id).map((version) => version.reason);

	it('saves one before an agent follows the owner, holding what the owner had', () => {
		const id = createChart();
		addShape(id, 'mine');
		addShape(id, 'agent 1', Agent);
		addShape(id, 'agent 2', Agent);

		const versions = charts.listVersions(id);
		expect(versions).toHaveLength(1);
		expect(versions[0]).toMatchObject({
			name: null,
			reason: 'before-agent',
			revision: 1,
			actor: Owner,
			nodeCount: 1,
		});
		const saved = charts.getVersion(id, versions[0]?.id as Id);
		expect(shapeTexts(saved.document)).toEqual(['mine']);
	});

	it('saves one when a different agent takes over', () => {
		const id = createChart();
		addShape(id, 'mine');
		addShape(id, 'one', Agent);
		addShape(id, 'two', OtherAgent);
		addShape(id, 'three', OtherAgent);
		expect(reasons(id)).toEqual(['before-agent', 'before-agent']);
		expect(charts.listVersions(id)[0]?.actor).toEqual(Agent);
	});

	it('saves another when the same agent comes back after more than half an hour', () => {
		const id = createChart();
		addShape(id, 'mine');
		addShape(id, 'one', Agent);
		services.clock.advanceMinutes(30);
		addShape(id, 'two', Agent);
		expect(reasons(id)).toHaveLength(1);
		services.clock.advanceMinutes(31);
		addShape(id, 'three', Agent);
		expect(reasons(id)).toHaveLength(2);
	});

	it('saves one for the owner every 20 minutes of editing, and none before', () => {
		const id = createChart();
		addShape(id, 'one');
		services.clock.advanceMinutes(20);
		addShape(id, 'two');
		expect(reasons(id)).toEqual([]);
		services.clock.advanceMinutes(1);
		addShape(id, 'three');
		expect(reasons(id)).toEqual(['periodic']);
		services.clock.advanceMinutes(20);
		addShape(id, 'four');
		expect(reasons(id)).toEqual(['periodic']);
		services.clock.advanceMinutes(1);
		addShape(id, 'five');
		expect(reasons(id)).toEqual(['periodic', 'periodic']);
	});

	it('is not put off by a new title, which is not a change to the drawing', () => {
		const id = createChart();
		addShape(id, 'one', Agent);
		services.clock.advanceMinutes(40);
		charts.updateDetails(id, { title: 'Renamed' });
		addShape(id, 'two', Agent);
		expect(reasons(id)).toEqual(['before-agent', 'before-agent']);
	});

	it('skips one that matches the newest, even at a later revision', () => {
		const id = createChart();
		addShape(id, 'kept');
		const before = charts.get(id).document;
		addShape(id, 'added', Agent);
		charts.edit(id, Agent, () => before);
		expect(reasons(id)).toHaveLength(1);
		addShape(id, 'other', OtherAgent);
		expect(reasons(id)).toHaveLength(1);
	});

	it('keeps the newest 100, and every named one', () => {
		const id = createChart();
		charts.saveVersion(id, 'First draft');
		for (let turn = 0; turn < 52; turn += 1) {
			addShape(id, `a${turn}`, Agent);
			addShape(id, `b${turn}`, OtherAgent);
		}
		const versions = charts.listVersions(id);
		const automatic = versions.filter((version) => version.name === null);
		expect(automatic).toHaveLength(100);
		expect(automatic[0]?.revision).toBe(103);
		expect(automatic.at(-1)?.revision).toBe(4);
		expect(versions.at(-1)?.name).toBe('First draft');
	});
});

describe('restoreVersion', () => {
	it('saves what was there, then goes in as a change that others see live', () => {
		const id = createChart();
		addShape(id, 'old');
		const { id: versionId } = charts.saveVersion(id, 'Good');
		addShape(id, 'new');
		const events: ChartEvent[] = [];
		charts.subscribe(id, (event) => events.push(event));

		const restored = charts.restoreVersion(id, versionId, Owner);
		expect(restored.revision).toBe(3);
		expect(shapeTexts(restored.document)).toEqual(['old']);
		expect(events).toMatchObject([{ type: 'operations', revision: 3, actor: Owner }]);
		const [saved] = charts.listVersions(id);
		expect(saved?.reason).toBe('before-restore');
		expect(shapeTexts(charts.getVersion(id, saved?.id as Id).document)).toEqual(['old', 'new']);
	});

	it('saves only one version when an agent restores', () => {
		const id = createChart();
		const { id: versionId } = charts.saveVersion(id, 'Empty');
		addShape(id, 'new');
		charts.restoreVersion(id, versionId, Agent);
		expect(charts.listVersions(id).map((version) => version.reason)).toEqual([
			'before-restore',
			'manual',
		]);
	});

	it('does nothing when the chart already looks like that', () => {
		const id = createChart();
		const { id: versionId } = charts.saveVersion(id, 'Empty');
		expect(charts.restoreVersion(id, versionId, Owner).revision).toBe(0);
		expect(charts.listVersions(id)).toHaveLength(1);
	});

	it('refuses a version that belongs to another chart', () => {
		const other = charts.saveVersion(createChart('Other'), 'Other').id;
		expect(codeOf(() => charts.restoreVersion(createChart(), other, Owner))).toBe(
			'VERSION_NOT_FOUND',
		);
	});
});

describe('the bin', () => {
	it('moves a chart between the two lists, and tells anyone with it open', () => {
		const id = createChart();
		const events: ChartEvent[] = [];
		charts.subscribe(id, (event) => events.push(event));
		charts.moveToBin(id);
		expect(charts.list()).toEqual([]);
		expect(charts.list({ bin: true }).map((chart) => chart.id)).toEqual([id]);
		expect(events).toEqual([{ type: 'deleted' }]);
		charts.restoreFromBin(id);
		expect(events).toEqual([{ type: 'deleted' }, { type: 'restored' }]);
		expect(charts.list().map((chart) => chart.id)).toEqual([id]);
	});

	it('refuses every change to a chart that is in it', () => {
		const id = createChart();
		const { id: versionId } = charts.saveVersion(id, 'Kept');
		charts.moveToBin(id);
		const attempts = [
			() => addShape(id, 'x'),
			() => charts.updateDetails(id, { title: 'x' }),
			() => charts.saveVersion(id, 'x'),
			() => charts.restoreVersion(id, versionId, Owner),
			() => charts.share(id),
			() => charts.duplicate(id),
		];
		expect(attempts.map(codeOf)).toEqual(attempts.map(() => 'CHART_IN_BIN'));
	});

	it('only deletes forever from the bin, and then nothing is left behind', () => {
		const id = createChart();
		addShape(id, 'x');
		charts.saveVersion(id, 'x');
		charts.share(id);
		expect(codeOf(() => charts.deleteForever(id))).toBe('CHART_NOT_IN_BIN');
		charts.moveToBin(id);
		charts.deleteForever(id);
		expect(codeOf(() => charts.get(id))).toBe('CHART_NOT_FOUND');
		for (const table of ['charts', 'chart_versions', 'chart_shares', 'applied_batches']) {
			const { sqlite } = services.connection;
			expect(sqlite.prepare(`select count(*) from ${table}`).pluck().get()).toBe(0);
		}
	});
});

describe('sharing', () => {
	it('keeps one link until it is stopped, and never brings that one back', () => {
		const id = createChart();
		addShape(id, 'shown');
		const { token, url } = charts.share(id);
		expect(url).toBe(`http://localhost:5174/shared/${token}`);
		expect(charts.share(id).token).toBe(token);
		expect(charts.getSummary(id).shared).toBe(true);
		expect(shapeTexts(charts.getShared(token).document)).toEqual(['shown']);
		charts.stopSharing(id);
		expect(charts.getSummary(id).shared).toBe(false);
		expect(charts.share(id).token).not.toBe(token);
		expect(codeOf(() => charts.getShared(token))).toBe('LINK_NOT_FOUND');
	});

	it('stops while the chart is in the bin', () => {
		const id = createChart();
		const { token } = charts.share(id);
		charts.moveToBin(id);
		expect(codeOf(() => charts.getShared(token))).toBe('LINK_NOT_FOUND');
	});
});

describe('create and list', () => {
	it('refuses a document with two pages of the same id, and tidies loose ends', () => {
		const page = createPage();
		expect(
			codeOf(() =>
				charts.create({ title: 'x', folder: null, document: createDocument([page, page]) }, Owner),
			),
		).toBe('INVALID_DOCUMENT');

		const line = createEdge({ source: nodeEndpoint('gone'), target: nodeEndpoint('gone') });
		const document = createDocument([createPage({ edges: { [line.id]: line } })]);
		expect(charts.create({ title: 'x', folder: null, document }, Owner).edgeCount).toBe(0);
	});

	it('finds charts by title or folder whatever the case, newest change first', () => {
		charts.create({ title: 'Éclair ordering', folder: null }, Owner);
		services.clock.advanceMinutes(1);
		charts.create({ title: 'Payments', folder: 'éclair' }, Owner);
		services.clock.advanceMinutes(1);
		charts.create({ title: 'Other', folder: null }, Owner);
		expect(charts.list({ query: ' ÉCLAIR ' }).map((chart) => chart.title)).toEqual([
			'Payments',
			'Éclair ordering',
		]);
		expect(charts.list({ folder: 'éclair' })).toHaveLength(1);
	});

	it('copies a chart without tying the two together', () => {
		const id = createChart('t'.repeat(200));
		addShape(id, 'original');
		const copy = charts.duplicate(id);
		expect(copy.title).toBe(`${'t'.repeat(195)} copy`);
		addShape(copy.id, 'added');
		expect(shapeTexts(charts.get(id).document)).toEqual(['original']);
	});

	it('announces a new title once, and not when nothing changed', () => {
		const id = createChart();
		const events: ChartEvent[] = [];
		charts.subscribe(id, (event) => events.push(event));
		charts.updateDetails(id, { folder: 'Work' });
		charts.updateDetails(id, { folder: 'Work' });
		expect(events).toEqual([{ type: 'details', title: 'Checkout', folder: 'Work' }]);
	});
});
