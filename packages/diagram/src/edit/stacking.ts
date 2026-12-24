import { isContainerShape } from '@chart/catalogue';
import type { ChartNode, Page } from '../model/schema.ts';
import { paintOrder } from '../render/paintOrder.ts';
import { LevelLimit } from './shared.ts';

export function isContainer(node: ChartNode): boolean {
	return isContainerShape(node.shape);
}

/** Every container, the one drawn on top first. */
export function containersFromTop(page: Page): ChartNode[] {
	return paintOrder(page).containers.toReversed();
}

/** The first free level above all of these. */
export function levelAbove(elements: Iterable<{ z: number }>): number {
	let top = -1;
	for (const { z } of elements) top = Math.max(top, z);
	return Math.min(LevelLimit, Math.floor(top) + 1);
}
