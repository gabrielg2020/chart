import { expect, it, vi } from 'vitest';
import { nodeRect } from '../geometry/bounds.ts';
import { unionRects } from '../geometry/rect.ts';
import { createDocument, createEdge, createNode, nodeEndpoint } from '../model/create.ts';
import { applyOperations, diffDocuments } from '../model/operations.ts';
import { isSame } from '../model/patch.ts';
import { type Endpoint, type Id, type Page, PageSchema, type Point } from '../model/schema.ts';
import { alignNodes, distributeNodes } from './arrange.ts';
import { addEdge, addNode, patchEdges, patchNodes, removeElements } from './change.ts';
import { copyElements, pasteElements } from './clipboard.ts';
import { dissolveContainers, fitContainer, placeInContainers } from './containers.ts';
import { groupNodes, setLocked, ungroupNodes, withGroups } from './group.ts';
import { moveElements, resizeNodes } from './move.ts';
import { reorderElements } from './order.ts';
import { snapMove } from './snap.ts';
import { pageOf } from './testing.ts';

/** Mulberry32: small, fast and the same every run. */
function seededRandom(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

function deepFreeze(value: unknown): void {
	if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return;
	Object.freeze(value);
	for (const field of Object.values(value)) deepFreeze(field);
}

function editor(random: () => number): (page: Page) => [name: string, next: Page] {
	const pick = <Item>(items: readonly Item[]): Item =>
		items[Math.floor(random() * items.length)] as Item;
	const between = (least: number, most: number): number => least + random() * (most - least);
	const point = (reach = 400): Point => ({ x: between(-reach, reach), y: between(-reach, reach) });
	const shapes = [
		'general.container',
		'general.lane-horizontal',
		'general.rectangle',
		'general.person',
	];

	const someIds = (page: Page): Id[] => {
		const all = [...Object.keys(page.nodes), ...Object.keys(page.edges)];
		const chosen = Array.from({ length: Math.floor(between(1, 7)) }, () => pick(all));
		return [...chosen, 'gone'].filter((id) => id !== undefined);
	};
	const endpoint = (page: Page): Endpoint =>
		random() < 0.25
			? { type: 'point', ...point() }
			: nodeEndpoint(pick([...Object.keys(page.nodes), 'gone']), pick(['auto', 'top', 'left']));

	const edits: Record<string, (page: Page, ids: Id[]) => Page> = {
		addNode: (page) => {
			const size = { width: between(1, 500), height: between(1, 400) };
			return addNode(page, createNode({ shape: pick(shapes), ...point(), ...size }));
		},
		addEdge: (page) => {
			const waypoints = random() < 0.5 ? [point(), point()] : [];
			const ends = { source: endpoint(page), target: endpoint(page) };
			return addEdge(page, createEdge({ ...ends, waypoints }));
		},
		move: (page, ids) => moveElements(page, ids, point(random() < 0.05 ? 3e6 : 200)),
		drag: (page, ids) => {
			const chosen = withGroups(page, ids);
			const { delta } = snapMove(page, chosen, point(200), { grid: 10, tolerance: 6 });
			return placeInContainers(moveElements(page, chosen, delta), chosen);
		},
		resize: (page, ids) => {
			const chosen = ids.flatMap((id) => page.nodes[id] ?? []);
			const odd = { ...point(), width: between(0, 50), height: 0 };
			const from = random() < 0.1 ? odd : (unionRects(chosen.map(nodeRect)) ?? odd);
			const to = { ...point(), width: between(-300, 900), height: between(-300, 900) };
			return resizeNodes(page, ids, from, random() < 0.1 ? from : to);
		},
		place: placeInContainers,
		remove: removeElements,
		dissolve: dissolveContainers,
		align: (page, ids) =>
			alignNodes(page, ids, pick(['left', 'centre', 'right', 'top', 'middle', 'bottom'])),
		distribute: (page, ids) => distributeNodes(page, ids, pick(['horizontal', 'vertical'])),
		reorder: (page, ids) =>
			reorderElements(page, ids, pick(['front', 'back', 'forward', 'backward'])),
		group: groupNodes,
		ungroup: ungroupNodes,
		lock: (page, ids) => setLocked(page, ids.slice(0, 1), true),
		unlock: (page, ids) => setLocked(page, ids, false),
		paste: (page, ids) => {
			const place = random() < 0.5 ? { offset: point(50) } : { centre: point() };
			return pasteElements(page, copyElements(page, ids), place).page;
		},
		patchNodes: (page, ids) =>
			patchNodes(page, ids, {
				parentId: pick([undefined, null, ...someIds(page)]),
				style: { fill: pick([null, 'red', 'blue'] as const), bold: true },
				properties: { [pick(['team', 'env'])]: pick([null, 'x']) },
			}),
		patchEdges: (page, ids) =>
			patchEdges(page, ids, {
				target: random() < 0.3 ? endpoint(page) : undefined,
				style: { stroke: pick([null, 'green'] as const) },
			}),
		fit: (page) => {
			const parents = Object.values(page.nodes).flatMap((node) => node.parentId ?? []);
			return fitContainer(page, pick([...parents, 'gone']));
		},
	};

	return (page) => {
		const count = Object.keys(page.nodes).length;
		const name = count < 5 ? 'addNode' : count > 60 ? 'remove' : pick(Object.keys(edits));
		return [name, (edits[name] as (typeof edits)[string])(page, someIds(page))];
	};
}

function faultsIn(page: Page): string[] {
	const faults = Object.values(page.edges)
		.filter((edge) =>
			[edge.source, edge.target].some((end) => end.type === 'node' && !page.nodes[end.nodeId]),
		)
		.map((edge) => `line ${edge.id} dangles`);
	for (const node of Object.values(page.nodes)) {
		const seen = new Set<Id>();
		for (let at = node; at.parentId !== null; at = page.nodes[at.parentId] as typeof node) {
			if (seen.has(at.id)) faults.push(`${node.id} is in a loop`);
			if (!page.nodes[at.parentId]) faults.push(`${at.id} has no parent`);
			if (seen.has(at.id) || !page.nodes[at.parentId]) break;
			seen.add(at.id);
		}
	}
	const parsed = PageSchema.safeParse(page);
	return parsed.success ? faults : [...faults, parsed.error.message];
}

/** Elements that came out equal but as new objects, which would redraw for nothing. */
function needlessCopies(before: Page, after: Page): string[] {
	if (before !== after && isSame(before, after)) return ['page'];
	return (['nodes', 'edges'] as const).flatMap((kind) =>
		Object.keys(after[kind]).filter(
			(id) => before[kind][id] !== after[kind][id] && isSame(before[kind][id], after[kind][id]),
		),
	);
}

function roundTrips(from: Page, to: Page): boolean {
	const [start, end] = [createDocument([from]), createDocument([to])];
	return isSame(applyOperations(start, diffDocuments(start, end)), end);
}

it.each([1, 2, 3, 4])('keeps the page sound through 1,000 random edits, seed %i', (seed) => {
	const random = seededRandom(seed);
	vi.spyOn(crypto, 'getRandomValues').mockImplementation((bytes) => {
		const view = bytes as unknown as Uint8Array;
		for (let index = 0; index < view.length; index++) view[index] = random() * 256;
		return bytes;
	});
	const edit = editor(random);
	const history: string[] = [];
	const effective = new Set<string>();
	let page = pageOf([]);
	for (let step = 0; step < 1_000; step++) {
		deepFreeze(page);
		const [name, next] = edit(page);
		history.push(name);
		if (next !== page) effective.add(name);
		const where = `step ${step}, after ${history.slice(-3).join(', ')}`;
		expect(faultsIn(next), where).toEqual([]);
		expect(needlessCopies(page, next), where).toEqual([]);
		expect(roundTrips(page, next), `${where}, forwards`).toBe(true);
		expect(roundTrips(next, page), `${where}, back`).toBe(true);
		page = next;
	}
	expect(effective.size).toBeGreaterThan(15);
});
