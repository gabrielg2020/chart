import { nodeRect } from '../geometry/bounds.ts';
import { type Rect, unionRects } from '../geometry/rect.ts';
import { ancestorIds } from '../model/hierarchy.ts';
import type { ChartNode, Id, Page, Point } from '../model/schema.ts';
import { editableNodes, shiftElements, tidyNumber } from './shared.ts';
import type { DistributeAxis, NodeAlignment } from './types.ts';

/** Shapes that keep their places relative to each other while they are arranged. */
interface Block {
	nodes: ChartNode[];
	rect: Rect;
}

function blockOf(nodes: ChartNode[]): Block {
	return { nodes, rect: unionRects(nodes.map(nodeRect)) as Rect };
}

/**
 * What gets lined up: a container counts once with its contents, and a group counts once. When a
 * single group is all there is, its members are lined up with each other.
 */
function arrangedBlocks(page: Page, ids: Iterable<Id>): Block[] {
	const nodes = editableNodes(page, ids);
	const chosen = new Set(nodes.map((node) => node.id));
	const outermost = nodes.filter(
		(node) => !ancestorIds(page, node.id).some((id) => chosen.has(id)),
	);
	const byGroup = Map.groupBy(outermost, (node) => node.groupId ?? `alone:${node.id}`);
	if (byGroup.size === 1) return outermost.map((node) => blockOf([node]));
	return Array.from(byGroup.values(), blockOf);
}

function shiftBlocks(page: Page, blocks: readonly Block[], shift: (block: Block) => Point): Page {
	const chosen = new Map(
		blocks.flatMap((block) => {
			const by = shift(block);
			return block.nodes.map((node) => [node.id, by] as const);
		}),
	);
	const shifts = new Map<Id, Point>();
	for (const id of Object.keys(page.nodes)) {
		const mover = [id, ...ancestorIds(page, id)].find((candidate) => chosen.has(candidate));
		if (mover !== undefined) shifts.set(id, chosen.get(mover) as Point);
	}
	return shiftElements(page, shifts);
}

export function alignNodes(page: Page, ids: Iterable<Id>, to: NodeAlignment): Page {
	const blocks = arrangedBlocks(page, ids);
	const bounds = unionRects(blocks.map((block) => block.rect));
	if (!bounds || blocks.length < 2) return page;
	return shiftBlocks(page, blocks, ({ rect }) => {
		const spareWidth = bounds.x + bounds.width - (rect.x + rect.width);
		const spareHeight = bounds.y + bounds.height - (rect.y + rect.height);
		switch (to) {
			case 'left':
				return { x: bounds.x - rect.x, y: 0 };
			case 'centre':
				return { x: (bounds.x - rect.x + spareWidth) / 2, y: 0 };
			case 'right':
				return { x: spareWidth, y: 0 };
			case 'top':
				return { x: 0, y: bounds.y - rect.y };
			case 'middle':
				return { x: 0, y: (bounds.y - rect.y + spareHeight) / 2 };
			case 'bottom':
				return { x: 0, y: spareHeight };
		}
	});
}

/** Spreads shapes out with equal gaps between them, leaving the two outer ones where they are. */
export function distributeNodes(page: Page, ids: Iterable<Id>, axis: DistributeAxis): Page {
	const start = axis === 'horizontal' ? 'x' : 'y';
	const size = axis === 'horizontal' ? 'width' : 'height';
	const blocks = arrangedBlocks(page, ids).sort(
		(a, b) => a.rect[start] + a.rect[size] / 2 - (b.rect[start] + b.rect[size] / 2),
	);
	const [first, last] = [blocks[0], blocks.at(-1)];
	if (!first || !last || blocks.length < 3) return page;

	const span = last.rect[start] + last.rect[size] - first.rect[start];
	const filled = blocks.reduce((total, block) => total + block.rect[size], 0);
	const gap = (span - filled) / (blocks.length - 1);
	const targets = new Map<Block, number>();
	let next = first.rect[start];
	for (const block of blocks) {
		targets.set(block, block === last ? last.rect[start] : tidyNumber(next));
		next += block.rect[size] + gap;
	}
	return shiftBlocks(page, blocks, (block) => {
		const by = (targets.get(block) as number) - block.rect[start];
		return axis === 'horizontal' ? { x: by, y: 0 } : { x: 0, y: by };
	});
}
