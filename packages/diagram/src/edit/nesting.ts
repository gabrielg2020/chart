import { nodeRect } from '../geometry/bounds.ts';
import { rectCentre, rectContainsPoint } from '../geometry/rect.ts';
import { ancestorIds } from '../model/hierarchy.ts';
import type { ChartNode, Endpoint, Id, Page } from '../model/schema.ts';
import { areaOf, putElements } from './shared.ts';
import { isContainer } from './stacking.ts';

/** Whether a container is larger than a shape and lies over its centre. */
function isAround(container: ChartNode, node: ChartNode): boolean {
	return (
		container.id !== node.id &&
		areaOf(container) > areaOf(node) &&
		rectContainsPoint(nodeRect(container), rectCentre(nodeRect(node)))
	);
}

/** The first of these containers that a shape fits in: larger, over its centre and not inside it. */
export function pickContainer(
	page: Page,
	containers: readonly ChartNode[],
	node: ChartNode,
): ChartNode | null {
	return (
		containers.find(
			(container) =>
				isAround(container, node) && !ancestorIds(page, container.id).includes(node.id),
		) ?? null
	);
}

/** Who is in what while shapes are being put into containers, kept up to date step by step. */
class Nesting {
	/** The one drawn on top first, leaving aside that contents are drawn over what holds them. */
	readonly #containers: ChartNode[];
	readonly #depths = new Map<Id, number>();
	readonly #parents = new Map<Id, Id | null>();
	readonly #children = new Map<Id, Set<Id>>();

	constructor(page: Page) {
		this.#containers = Object.values(page.nodes)
			.filter(isContainer)
			.sort((a, b) => b.z - a.z || (a.id < b.id ? 1 : -1));
		for (const { id, parentId } of Object.values(page.nodes)) {
			this.#depths.set(id, ancestorIds(page, id).length);
			this.#link(id, parentId);
		}
	}

	/** The innermost container around a shape, and of equals the one drawn on top. */
	containerFor(node: ChartNode): ChartNode | null {
		const holdsSomething = (this.#children.get(node.id)?.size ?? 0) > 0;
		let best: ChartNode | null = null;
		let bestDepth = -1;
		for (const container of this.#containers) {
			const depth = this.#depths.get(container.id) ?? 0;
			if (depth <= bestDepth || !isAround(container, node)) continue;
			if (holdsSomething && this.#isInside(container.id, node.id)) continue;
			best = container;
			bestDepth = depth;
		}
		return best;
	}

	move(id: Id, parentId: Id | null): void {
		const before = this.#parents.get(id) ?? null;
		if (before !== null) this.#children.get(before)?.delete(id);
		this.#link(id, parentId);
		const depth = parentId === null ? 0 : (this.#depths.get(parentId) ?? 0) + 1;
		const by = depth - (this.#depths.get(id) ?? 0);
		const moved = new Set([id]);
		// A set can be added to while it is walked, so this goes through everything inside.
		for (const inside of moved) {
			this.#depths.set(inside, (this.#depths.get(inside) ?? 0) + by);
			for (const child of this.#children.get(inside) ?? []) moved.add(child);
		}
	}

	#link(id: Id, parentId: Id | null): void {
		this.#parents.set(id, parentId);
		if (parentId === null) return;
		const siblings = this.#children.get(parentId);
		if (siblings) siblings.add(id);
		else this.#children.set(parentId, new Set([id]));
	}

	#isInside(id: Id, outer: Id): boolean {
		const passed = new Set<Id>();
		for (
			let at: Id | null = id;
			at !== null && !passed.has(at);
			at = this.#parents.get(at) ?? null
		) {
			if (at === outer) return true;
			passed.add(at);
		}
		return false;
	}
}

/** Gives each of these its container by position, unless it sits inside another of them. */
export function settleNodes(page: Page, nodes: readonly ChartNode[]): Page {
	const settling = new Set(nodes.map((node) => node.id));
	const outermost = nodes
		.filter((node) => !ancestorIds(page, node.id).some((id) => settling.has(id)))
		// Large ones first, so a small container can land in a large one that has just been placed.
		.sort((a, b) => areaOf(b) - areaOf(a));

	const nesting = new Nesting(page);
	const moved: ChartNode[] = [];
	for (const node of outermost) {
		const parentId = nesting.containerFor(node)?.id ?? null;
		if (parentId === node.parentId) continue;
		nesting.move(node.id, parentId);
		moved.push({ ...node, parentId });
	}
	return putElements(page, moved);
}

/** Takes shapes off the page with their lines, lifting what was inside into the next container up. */
export function dropNodes(
	page: Page,
	doomed: ReadonlySet<Id>,
	doomedEdges?: ReadonlySet<Id>,
): Page {
	const isGone = (endpoint: Endpoint): boolean =>
		endpoint.type === 'node' && doomed.has(endpoint.nodeId);
	const edges = Object.entries(page.edges).filter(
		([id, edge]) => !doomedEdges?.has(id) && !isGone(edge.source) && !isGone(edge.target),
	);
	const nodes = Object.entries(page.nodes)
		.filter(([id]) => !doomed.has(id))
		.map(([id, node]): [Id, ChartNode] => {
			if (node.parentId === null || !doomed.has(node.parentId)) return [id, node];
			const parentId = ancestorIds(page, id).find((ancestor) => !doomed.has(ancestor)) ?? null;
			return [id, { ...node, parentId }];
		});
	const losesNodes = nodes.length < Object.keys(page.nodes).length;
	const losesEdges = edges.length < Object.keys(page.edges).length;
	if (!losesNodes && !losesEdges) return page;
	return {
		...page,
		nodes: losesNodes ? Object.fromEntries(nodes) : page.nodes,
		edges: losesEdges ? Object.fromEntries(edges) : page.edges,
	};
}
