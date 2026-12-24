import { getShape } from '@chart/catalogue';
import { nodeOuterRect } from '../geometry/bounds.ts';
import { ContainerHeaderSize, laneHeader } from '../geometry/nodeText.ts';
import { unionRects } from '../geometry/rect.ts';
import { descendantIds } from '../model/hierarchy.ts';
import type { ChartNode, Id, Page } from '../model/schema.ts';
import { dropNodes, pickContainer, settleNodes } from './nesting.ts';
import {
	CoordinateLimit,
	clamp,
	editableNodes,
	findNode,
	LargestNode,
	presentNodes,
	putElements,
	SmallestNode,
	tidyNumber,
} from './shared.ts';
import { containersFromTop, isContainer } from './stacking.ts';

/** The container a shape belongs to where it is now: the deepest larger one that holds its centre. */
export function containerFor(page: Page, node: ChartNode): ChartNode | null {
	return pickContainer(page, containersFromTop(page), node);
}

/** Puts shapes into the container under them, or takes them out of one they have left. */
export function placeInContainers(page: Page, ids: Iterable<Id>): Page {
	return settleNodes(page, editableNodes(page, ids));
}

/** Removes the frames and keeps what was inside them. */
export function dissolveContainers(page: Page, ids: Iterable<Id>): Page {
	const frames = editableNodes(page, ids).filter(isContainer);
	return dropNodes(page, new Set(frames.map((node) => node.id)));
}

/** Shrinks or grows a container around its contents, with room for its title. */
export function fitContainer(page: Page, id: Id, padding = 24): Page {
	const container = findNode(page, id);
	const shape = getShape(container?.shape ?? '');
	if (!container || container.locked || shape.kind !== 'container') return page;
	const contents = presentNodes(page, descendantIds(page, [id]));
	const inner = unionRects(contents.map(nodeOuterRect));
	if (!inner) return page;

	const largest = { x: 0, y: 0, width: LargestNode, height: LargestNode };
	const titleOnLeft = shape.frame === 'swimlane-horizontal';
	const titleWidth = titleOnLeft ? (laneHeader(shape, largest)?.width ?? 0) : 0;
	const titleHeight = titleOnLeft ? 0 : ContainerHeaderSize;
	const left = inner.x - padding - titleWidth;
	const top = inner.y - padding - titleHeight;
	const right = inner.x + inner.width + padding;
	const bottom = inner.y + inner.height + padding;
	return putElements(page, [
		{
			...container,
			x: clamp(tidyNumber(left), -CoordinateLimit, CoordinateLimit),
			y: clamp(tidyNumber(top), -CoordinateLimit, CoordinateLimit),
			width: clamp(tidyNumber(right - left), SmallestNode, LargestNode),
			height: clamp(tidyNumber(bottom - top), SmallestNode, LargestNode),
		},
	]);
}
