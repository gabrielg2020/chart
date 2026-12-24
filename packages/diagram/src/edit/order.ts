import { nodeOuterRect } from '../geometry/bounds.ts';
import { type Rect, rectsOverlap, unionRects } from '../geometry/rect.ts';
import { nodeDepth } from '../model/hierarchy.ts';
import type { ChartEdge, ChartNode, Id, Page } from '../model/schema.ts';
import { paintOrder } from '../render/paintOrder.ts';
import {
	editableEdges,
	editableNodes,
	findNode,
	LevelLimit,
	loosePoints,
	putElements,
} from './shared.ts';
import type { StackMove } from './types.ts';

interface Layer {
	id: Id;
	z: number;
	/** Null for a line that is attached to nothing on the page. */
	rect: Rect | null;
}

/** Roughly where a line runs, taken from the shapes and bends it connects. */
function lineRect(page: Page, edge: ChartEdge): Rect | null {
	const ends = [edge.source, edge.target].flatMap((endpoint) => {
		const node = endpoint.type === 'node' ? findNode(page, endpoint.nodeId) : undefined;
		return node ? nodeOuterRect(node) : [];
	});
	const points = loosePoints(edge).map((point) => ({ ...point, width: 0, height: 0 }));
	return unionRects([...ends, ...points]);
}

/** The page's elements in stacks that never mix when drawn, each from bottom to top. */
function stacksOf(page: Page): Layer[][] {
	const { containers, edges, nodes } = paintOrder(page);
	const layerOf = (node: ChartNode): Layer => ({
		id: node.id,
		z: node.z,
		rect: nodeOuterRect(node),
	});
	const containersByDepth = Map.groupBy(containers, (node) => nodeDepth(page, node.id));
	return [
		...Array.from(containersByDepth.values(), (level) => level.map(layerOf)),
		edges.map((edge) => ({ id: edge.id, z: edge.z, rect: lineRect(page, edge) })),
		nodes.map(layerOf),
	];
}

function overlaps(a: Layer, b: Layer): boolean {
	return a.rect !== null && b.rect !== null && rectsOverlap(a.rect, b.rect);
}

/** Lifts each chosen layer just past the next one that overlaps it, keeping their own order. */
function stepUp(stack: readonly Layer[], chosen: ReadonlySet<Id>): Layer[] {
	const order = [...stack];
	for (let index = order.length - 1; index >= 0; index--) {
		const layer = order[index] as Layer;
		if (!chosen.has(layer.id)) continue;
		const past = order.findIndex(
			(other, at) => at > index && !chosen.has(other.id) && overlaps(layer, other),
		);
		if (past === -1) continue;
		const passed = order.slice(index, past + 1);
		order.splice(
			index,
			passed.length,
			...passed.filter((other) => !chosen.has(other.id)),
			...passed.filter((other) => chosen.has(other.id)),
		);
	}
	return order;
}

function reorderStack(stack: Layer[], chosen: ReadonlySet<Id>, to: StackMove): Layer[] {
	switch (to) {
		case 'front':
		case 'back': {
			const picked = stack.filter((layer) => chosen.has(layer.id));
			const others = stack.filter((layer) => !chosen.has(layer.id));
			return to === 'front' ? [...others, ...picked] : [...picked, ...others];
		}
		case 'forward':
			return stepUp(stack, chosen);
		case 'backward':
			return stepUp(stack.toReversed(), chosen).toReversed();
	}
}

const smallestStep = 1e-4;

/** New levels for the chosen layers that give this order, or for all of them when there is no room. */
function levelsFor(order: readonly Layer[], chosen: ReadonlySet<Id>): Map<Id, number> {
	const levels = new Map<Id, number>();
	const renumbered = new Map(order.map((layer, index) => [layer.id, index]));
	for (let start = 0; start < order.length; start++) {
		if (!chosen.has((order[start] as Layer).id)) continue;
		let end = start;
		while (end < order.length && chosen.has((order[end] as Layer).id)) end++;
		const count = end - start;
		const below = order[start - 1]?.z;
		const above = order[end]?.z;
		let first: number;
		let step = 1;
		if (above === undefined) {
			first = Math.floor(below ?? -1) + 1;
		} else if (below === undefined) {
			first = Math.ceil(above) - count;
		} else {
			step = (above - below) / (count + 1);
			first = below + step;
		}
		const last = first + step * (count - 1);
		if (step < smallestStep || first < -LevelLimit || last > LevelLimit) return renumbered;
		for (let index = start; index < end; index++) {
			levels.set((order[index] as Layer).id, first + step * (index - start));
		}
		start = end;
	}
	return levels;
}

/**
 * Moves elements up or down among their own kind. Containers, lines and other shapes are drawn in
 * separate layers, so an element never passes one of another kind.
 */
export function reorderElements(page: Page, ids: Iterable<Id>, to: StackMove): Page {
	const given = [...ids];
	const chosen = new Set(
		[...editableNodes(page, given), ...editableEdges(page, given)].map((element) => element.id),
	);
	const levels = new Map<Id, number>();
	for (const stack of stacksOf(page)) {
		if (!stack.some((layer) => chosen.has(layer.id))) continue;
		const order = reorderStack(stack, chosen, to);
		if (order.every((layer, index) => layer === stack[index])) continue;
		for (const [id, z] of levelsFor(order, chosen)) levels.set(id, z);
	}
	const withLevel = <Element extends { id: Id; z: number }>(elements: Element[]): Element[] =>
		elements.flatMap((element) => {
			const z = levels.get(element.id);
			return z === undefined ? [] : { ...element, z };
		});
	return putElements(
		page,
		withLevel(Object.values(page.nodes)),
		withLevel(Object.values(page.edges)),
	);
}
