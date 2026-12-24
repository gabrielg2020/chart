import { isContainerShape } from '@chart/catalogue';
import {
	type ChartNode,
	inflateRect,
	nodeOuterRect,
	nodeRect,
	nodeTextLayout,
	type Page,
	type Point,
	type Rect,
	rectContainsRect,
	rectsOverlap,
} from '@chart/diagram';
import { titleBand } from './hitTest.ts';
import { GridSize } from './settings.ts';

/** Kept clear inside the borders of containers. */
const gap = 16;
/** Kept clear between shapes, so that a line between them can be seen. */
const lineGap = 56;
const step = GridSize * 2;
/** How many steps to look in each direction. */
const furthest = 80;

/** Whether a new shape would run into this one. Well inside a container it does not. */
function blocks(other: ChartNode, area: Rect): boolean {
	if (!isContainerShape(other.shape)) {
		return rectsOverlap(nodeOuterRect(other), inflateRect(area, lineGap));
	}
	const roomy = inflateRect(area, gap);
	if (!rectsOverlap(nodeRect(other), roomy)) return false;
	const title = [titleBand(other), nodeTextLayout(other).covers];
	return (
		!rectContainsRect(nodeRect(other), roomy) ||
		title.some((rect) => rect !== null && rectsOverlap(rect, roomy))
	);
}

/** The steps that make a square ring, the nearest first, and to the right before anywhere else. */
function ring(distance: number): Point[] {
	if (distance === 0) return [{ x: 0, y: 0 }];
	const cells: Point[] = [];
	for (let along = -distance; along <= distance; along++) {
		cells.push({ x: distance, y: along }, { x: -distance, y: along });
		if (Math.abs(along) < distance)
			cells.push({ x: along, y: distance }, { x: along, y: -distance });
	}
	return cells.sort(
		(a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) || b.x - a.x || b.y - a.y,
	);
}

/** Where a new shape fits with its text clear of everything, as near as can be to where it is. */
export function freeSpot(page: Page, node: ChartNode): Point {
	const wanted = nodeOuterRect(node);
	const searched = inflateRect(wanted, furthest * step + lineGap);
	const others = Object.values(page.nodes).filter((other) =>
		rectsOverlap(nodeOuterRect(other), searched),
	);
	for (let distance = 0; distance <= furthest; distance++) {
		for (const cell of ring(distance)) {
			const by = { x: cell.x * step, y: cell.y * step };
			const area = { ...wanted, x: wanted.x + by.x, y: wanted.y + by.y };
			if (!others.some((other) => blocks(other, area)))
				return { x: node.x + by.x, y: node.y + by.y };
		}
	}
	return { x: node.x, y: node.y };
}
