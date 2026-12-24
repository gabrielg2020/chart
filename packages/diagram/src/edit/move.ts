import type { Rect } from '../geometry/rect.ts';
import type { ChartEdge, ChartNode, Id, Page, Point } from '../model/schema.ts';
import {
	CoordinateLimit,
	clamp,
	editableEdges,
	editableNodes,
	hasFreeEnd,
	LargestNode,
	limitMove,
	loosePoints,
	putElements,
	SmallestNode,
	shiftElements,
	tidyNumber,
	withContents,
} from './shared.ts';

/** Moves shapes with their contents, along with the lines and bends between them. */
export function moveElements(page: Page, ids: Iterable<Id>, delta: Point): Page {
	const selected = new Set(ids);
	const nodeIds = withContents(page, editableNodes(page, selected));
	const lines = editableEdges(page, selected).filter(hasFreeEnd);
	const points = [
		...Array.from(nodeIds, (id) => page.nodes[id] as ChartNode),
		...lines.flatMap(loosePoints),
	];
	const by = limitMove(points, delta);
	if (by.x === 0 && by.y === 0) return page;
	return shiftElements(
		page,
		new Map(Array.from(nodeIds, (id) => [id, by])),
		new Map(lines.map((edge) => [edge.id, by])),
	);
}

interface Span {
	start: number;
	size: number;
}

/** Keeps the target at least `least` long, holding still whichever end the owner is not dragging. */
function clampSpan(from: Span, to: Span, least: number): Span {
	if (to.size >= least) return to;
	const end = to.start + to.size;
	if (Math.abs(to.start - from.start) < 0.01) return { start: to.start, size: least };
	if (Math.abs(end - (from.start + from.size)) < 0.01) return { start: end - least, size: least };
	return { start: to.start + (to.size - least) / 2, size: least };
}

/** How one axis of the old box maps onto the new one. Null when the axis is unchanged. */
function axisScale(
	from: Span,
	to: Span,
): { point: (at: number) => number; span: (span: Span) => Span } | null {
	if (from.start === to.start && from.size === to.size) return null;
	const target = clampSpan(from, to, Math.min(SmallestNode, Math.max(from.size, 1)));
	const scale = from.size > 0 ? target.size / from.size : 1;
	const point = (at: number): number => target.start + (at - from.start) * scale;
	return {
		point: (at) => clamp(tidyNumber(point(at)), -CoordinateLimit, CoordinateLimit),
		span: (span) => {
			const size = clamp(span.size * scale, Math.min(SmallestNode, span.size), LargestNode);
			const last = target.start + target.size - size;
			const start =
				size > span.size * scale ? Math.min(point(span.start), last) : point(span.start);
			return {
				start: clamp(tidyNumber(start), -CoordinateLimit, CoordinateLimit),
				size: tidyNumber(size),
			};
		},
	};
}

/** Scales the given shapes from one box to another. The contents of a container stay put. */
export function resizeNodes(page: Page, ids: Iterable<Id>, from: Rect, to: Rect): Page {
	const across = axisScale({ start: from.x, size: from.width }, { start: to.x, size: to.width });
	const down = axisScale({ start: from.y, size: from.height }, { start: to.y, size: to.height });
	if (!across && !down) return page;

	const resized = new Map<Id, ChartNode>();
	for (const node of editableNodes(page, ids)) {
		const x = across?.span({ start: node.x, size: node.width });
		const y = down?.span({ start: node.y, size: node.height });
		resized.set(node.id, {
			...node,
			x: x?.start ?? node.x,
			width: x?.size ?? node.width,
			y: y?.start ?? node.y,
			height: y?.size ?? node.height,
		});
	}

	const isResized = (end: ChartEdge['source']): boolean =>
		end.type === 'node' && resized.has(end.nodeId);
	const bent = Object.values(page.edges)
		.filter((edge) => edge.waypoints.length > 0 && isResized(edge.source) && isResized(edge.target))
		.map((edge) => ({
			...edge,
			waypoints: edge.waypoints.map(({ x, y }) => ({
				x: across?.point(x) ?? x,
				y: down?.point(y) ?? y,
			})),
		}));
	return putElements(page, resized.values(), bent);
}
