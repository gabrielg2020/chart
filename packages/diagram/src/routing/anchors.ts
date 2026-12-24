import { type GeometryName, getShape } from '@chart/catalogue';
import { nodeTextLayout } from '../geometry/nodeText.ts';
import { shapeOutline } from '../geometry/outline.ts';
import { type ChartNode, type Point, type Side, Sides } from '../model/schema.ts';
import { flattenPath } from './flatten.ts';

/** Space between the text under an icon and the tip of a line. */
const textGap = 4;
/** Two sides can reach the same place on a round shape. The one that faces it more should win. */
const cornerCost = 4;
const maxCachedOutlines = 4_000;
const straightSided: ReadonlySet<GeometryName> = new Set(['rectangle', 'table', 'text']);
const cornerRadii: Partial<Record<GeometryName, number>> = { rounded: 12, callout: 8 };

const outlines = new Map<string, number[][]>();

/** The outline as it is drawn, flattened, with the top left of the shape at zero. */
function outlineOf(node: ChartNode, geometry: GeometryName): number[][] {
	const radius = node.style.cornerRadius ?? cornerRadii[geometry] ?? 0;
	const key = `${geometry} ${node.width} ${node.height} ${radius}`;
	let outline = outlines.get(key);
	if (!outline) {
		const rect = { x: 0, y: 0, width: node.width, height: node.height };
		outline = flattenPath(shapeOutline(geometry, rect, radius).outline);
		if (outlines.size >= maxCachedOutlines) outlines.clear();
		outlines.set(key, outline);
	}
	return outline;
}

/** Where a line across the shape at `at` first meets the outline, coming from the given side. */
function castOnto(outline: number[][], side: Side, at: number): number | null {
	const isAcross = side === 'left' || side === 'right';
	const isNear = side === 'left' || side === 'top';
	const alongIndex = isAcross ? 1 : 0;
	const depthIndex = isAcross ? 0 : 1;
	let best: number | null = null;
	for (const part of outline) {
		for (let index = 0; index + 3 < part.length; index += 2) {
			const a = part[index + alongIndex] as number;
			const b = part[index + 2 + alongIndex] as number;
			if (Math.min(a, b) > at || Math.max(a, b) < at) continue;
			const depthA = part[index + depthIndex] as number;
			const depthB = part[index + 2 + depthIndex] as number;
			const hits = a === b ? [depthA, depthB] : [depthA + ((depthB - depthA) * (at - a)) / (b - a)];
			for (const depth of hits) {
				if (best === null || (isNear ? depth < best : depth > best)) best = depth;
			}
		}
	}
	return best;
}

function rectangleAnchor(node: ChartNode, side: Side, offset: number): Point {
	switch (side) {
		case 'top':
			return { x: node.x + node.width * offset, y: node.y };
		case 'bottom':
			return { x: node.x + node.width * offset, y: node.y + node.height };
		case 'left':
			return { x: node.x, y: node.y + node.height * offset };
		case 'right':
			return { x: node.x + node.width, y: node.y + node.height * offset };
	}
}

/**
 * The point on a shape's outline where a line meets the given side. Under an icon this is below
 * its text, so a line never runs through the words.
 */
export function nodeAnchor(node: ChartNode, side: Side, offset: number): Point {
	const anchor = rectangleAnchor(node, side, offset);
	const shape = getShape(node.shape);
	if (side === 'bottom') {
		const { isBelow, covers } = nodeTextLayout(node);
		if (isBelow && covers) return { x: anchor.x, y: covers.y + covers.height + textGap };
	}
	if (shape.kind !== 'shape' || straightSided.has(shape.geometry)) return anchor;
	const isAcross = side === 'left' || side === 'right';
	const at = isAcross ? node.height * offset : node.width * offset;
	const depth = castOnto(outlineOf(node, shape.geometry), side, at);
	if (depth === null) return anchor;
	return isAcross ? { x: node.x + depth, y: anchor.y } : { x: anchor.x, y: node.y + depth };
}

/** The place on a shape's outline nearest to a point, as a side and how far along it. */
export function anchorNear(node: ChartNode, point: Point): { side: Side; offset: number } {
	let best: { side: Side; offset: number } = { side: 'top', offset: 0.5 };
	let bestDistance = Number.POSITIVE_INFINITY;
	for (const side of Sides) {
		const isAcross = side === 'left' || side === 'right';
		const along = isAcross ? (point.y - node.y) / node.height : (point.x - node.x) / node.width;
		const offset = Math.min(1, Math.max(0, along));
		const anchor = nodeAnchor(node, side, offset);
		const distance =
			Math.hypot(anchor.x - point.x, anchor.y - point.y) + Math.abs(offset - 0.5) * cornerCost;
		if (distance < bestDistance - 1e-6) {
			bestDistance = distance;
			best = { side, offset };
		}
	}
	return best;
}

/** How far from the middle of a side a line may sit before it looks as if it is falling off. */
export function sideInset(node: ChartNode, side: Side): number {
	const length = side === 'left' || side === 'right' ? node.height : node.width;
	const shape = getShape(node.shape);
	const isPointed =
		shape.kind === 'shape' &&
		['ellipse', 'diamond', 'triangle', 'cloud', 'hexagon'].includes(shape.geometry);
	return isPointed ? length * 0.36 : Math.min(length * 0.22, 24);
}
