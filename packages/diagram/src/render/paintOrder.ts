import { isContainerShape } from '@chart/catalogue';
import { nodeDepth } from '../model/hierarchy.ts';
import type { ChartEdge, ChartNode, Id, Page } from '../model/schema.ts';

export interface PaintOrder {
	containers: ChartNode[];
	edges: ChartEdge[];
	nodes: ChartNode[];
}

interface Stacked {
	id: Id;
	z: number;
}

/** Ids settle ties, because the order of a record can change after an undo or a reload. */
function byHeight(a: Stacked, b: Stacked): number {
	if (a.z !== b.z) return a.z - b.z;
	if (a.id === b.id) return 0;
	return a.id < b.id ? -1 : 1;
}

/** What to draw first to last. The text of the lines goes on top of all of it. */
export function paintOrder(page: Page): PaintOrder {
	const all = Object.values(page.nodes);
	const containers = all.filter((node) => isContainerShape(node.shape));
	const depths = new Map(containers.map((node) => [node.id, nodeDepth(page, node.id)]));
	const depthOf = (node: ChartNode): number => depths.get(node.id) ?? 0;
	return {
		containers: containers.sort((a, b) => depthOf(a) - depthOf(b) || byHeight(a, b)),
		edges: Object.values(page.edges).sort(byHeight),
		nodes: all.filter((node) => !isContainerShape(node.shape)).sort(byHeight),
	};
}
