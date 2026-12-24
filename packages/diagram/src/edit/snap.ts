import { nodeRect } from '../geometry/bounds.ts';
import { type Rect, rectCentre, rectContainsPoint, unionRects } from '../geometry/rect.ts';
import type { ChartNode, Id, Page, Point } from '../model/schema.ts';
import {
	areaOf,
	editableEdges,
	editableNodes,
	hasFreeEnd,
	loosePoints,
	tidyNumber,
	withContents,
} from './shared.ts';
import { containersFromTop } from './stacking.ts';
import type { Guide, SnapOptions } from './types.ts';

export const DefaultGrid = 10;
const defaultTolerance = 6;

/** How far apart two shapes may be, across the direction they line up in, and still line up. */
const reach = 400;
const sameLine = 0.02;

type Axis = Guide['axis'];

interface Extent {
	start: number;
	size: number;
}

/** A shape that stays still while others move, seen along one axis and across it. */
interface Neighbour {
	along: Extent;
	across: Extent;
	/** It holds what is moving, so only its middle is worth lining up with. */
	holds: boolean;
	/** It shares a container with what is moving, so its gaps are worth matching. */
	sibling: boolean;
}

function extentOf(rect: Rect, axis: Axis): Extent {
	return axis === 'x' ? { start: rect.x, size: rect.width } : { start: rect.y, size: rect.height };
}

function endOf(extent: Extent): number {
	return extent.start + extent.size;
}

function gapBetween(a: Extent, b: Extent): number {
	return Math.max(0, b.start - endOf(a), a.start - endOf(b));
}

interface Match {
	at: number;
	/** How far the moving box has to go to line up. */
	by: number;
}

function linesUp(moving: Extent, still: Neighbour): Match[] {
	const { along, holds } = still;
	const middle = along.start + along.size / 2;
	const centre = { at: middle, by: middle - (moving.start + moving.size / 2) };
	if (holds) return [centre];
	return [
		centre,
		...[along.start, endOf(along)].flatMap((at) => [
			{ at, by: at - moving.start },
			{ at, by: at - endOf(moving) },
		]),
	];
}

interface Gap {
	from: number;
	to: number;
}

interface Spacing {
	by: number;
	/** The equal gaps, once the box has moved. */
	gaps: Gap[];
	across: Extent[];
}

/** Places where the gap to a neighbour would equal another gap in the same row or column. */
function equalSpacings(moving: Extent, across: Extent, neighbours: Neighbour[]): Spacing[] {
	const row = neighbours.filter(
		(still) => still.sibling && !still.holds && gapBetween(across, still.across) === 0,
	);
	const centre = moving.start + moving.size / 2;
	const before = row
		.filter(({ along }) => along.start + along.size / 2 < centre)
		.sort((a, b) => endOf(b.along) - endOf(a.along));
	const after = row
		.filter(({ along }) => along.start + along.size / 2 >= centre)
		.sort((a, b) => a.along.start - b.along.start);
	const [left, right] = [before[0], after[0]];
	const roomFrom = left ? endOf(left.along) : Number.NEGATIVE_INFINITY;
	const roomTo = right ? right.along.start : Number.POSITIVE_INFINITY;

	const spacings: Spacing[] = [];
	const offer = (start: number, gaps: [Gap, Gap], shapes: Neighbour[]): void => {
		const width = gaps[0].to - gaps[0].from;
		if (width <= 0 || width > reach || start < roomFrom || start + moving.size > roomTo) return;
		spacings.push({ by: start - moving.start, gaps, across: shapes.map((shape) => shape.across) });
	};
	if (left && right) {
		const start = (roomFrom + roomTo - moving.size) / 2;
		const gaps: [Gap, Gap] = [
			{ from: roomFrom, to: start },
			{ from: start + moving.size, to: roomTo },
		];
		offer(start, gaps, [left, right]);
	}
	const beforeLeft = left && before.find(({ along }) => endOf(along) < left.along.start);
	if (beforeLeft) {
		const gap = { from: endOf(beforeLeft.along), to: left.along.start };
		const start = roomFrom + gap.to - gap.from;
		offer(start, [gap, { from: roomFrom, to: start }], [beforeLeft, left]);
	}
	const afterRight = right && after.find(({ along }) => along.start > endOf(right.along));
	if (afterRight) {
		const gap = { from: endOf(right.along), to: afterRight.along.start };
		const start = roomTo - (gap.to - gap.from) - moving.size;
		offer(start, [gap, { from: start + moving.size, to: roomTo }], [right, afterRight]);
	}
	return spacings;
}

function closest<Option extends { by: number }>(
	options: readonly Option[],
	tolerance: number,
): Option | undefined {
	let best: Option | undefined;
	for (const option of options) {
		if (Math.abs(option.by) > tolerance) continue;
		if (!best || Math.abs(option.by) < Math.abs(best.by)) best = option;
	}
	return best;
}

/** How far to nudge the moving box along one axis: to a line first, then a gap, then the grid. */
function pull(
	moving: Extent,
	across: Extent,
	neighbours: Neighbour[],
	{ grid, tolerance }: Required<SnapOptions>,
): number {
	const lines = neighbours
		.filter((still) => gapBetween(across, still.across) <= reach)
		.flatMap((still) => linesUp(moving, still));
	const match =
		closest(lines, tolerance) ?? closest(equalSpacings(moving, across, neighbours), tolerance);
	if (match) return match.by;
	return grid ? Math.round(moving.start / grid) * grid - moving.start : 0;
}

function spanOf(extents: readonly Extent[]): Gap {
	return {
		from: Math.min(...extents.map((extent) => extent.start)),
		to: Math.max(...extents.map(endOf)),
	};
}

/** Everything that lines up along one axis once the box is in place. */
function guidesFor(axis: Axis, moving: Extent, across: Extent, neighbours: Neighbour[]): Guide[] {
	const guides: Guide[] = [];
	for (const still of neighbours) {
		if (gapBetween(across, still.across) > reach) continue;
		const matches = linesUp(moving, still);
		const met = matches.filter((match) => Math.abs(match.by) < sameLine);
		// Shapes of one size meet at both edges and the middle, where one line says enough.
		const shown = met[0] === matches[0] ? met.slice(0, 1) : met;
		for (const { at } of shown) guides.push({ axis, at, ...spanOf([across, still.across]) });
	}
	for (const spacing of equalSpacings(moving, across, neighbours)) {
		if (Math.abs(spacing.by) >= sameLine) continue;
		const shared = [across, ...spacing.across];
		const from = Math.max(...shared.map((extent) => extent.start));
		const to = Math.min(...shared.map(endOf));
		const at = from <= to ? (from + to) / 2 : across.start + across.size / 2;
		for (const gap of spacing.gaps) guides.push({ axis: axis === 'x' ? 'y' : 'x', at, ...gap });
	}
	return guides;
}

function mergeGuides(guides: readonly Guide[]): Guide[] {
	const merged = new Map<string, Guide>();
	for (const guide of guides) {
		const at = tidyNumber(guide.at);
		const key = `${guide.axis}${at}`;
		const other = merged.get(key) ?? guide;
		merged.set(key, {
			axis: guide.axis,
			at,
			from: Math.min(other.from, guide.from),
			to: Math.max(other.to, guide.to),
		});
	}
	return [...merged.values()];
}

/** The box that lines up with other things: the chosen shapes, or the chosen lines on their own. */
function movingBox(page: Page, ids: ReadonlySet<Id>, nodes: readonly ChartNode[]): Rect | null {
	if (nodes.length > 0) return unionRects(nodes.map(nodeRect));
	const points = editableEdges(page, ids).filter(hasFreeEnd).flatMap(loosePoints);
	return unionRects(points.map((point) => ({ ...point, width: 0, height: 0 })));
}

function moveRect(rect: Rect, by: Point): Rect {
	return { ...rect, x: rect.x + by.x, y: rect.y + by.y };
}

/**
 * Adjusts a move so the selection lines up with the edges and middles of shapes near it, or sits
 * at an equal gap from its neighbours, or lands on the grid. An axis that is not moving is left
 * alone, so a drag held to one direction stays on it.
 */
export function snapMove(
	page: Page,
	ids: ReadonlySet<Id>,
	delta: Point,
	options: SnapOptions = {},
): { delta: Point; guides: Guide[] } {
	const settings = {
		grid: options.grid === undefined ? DefaultGrid : options.grid,
		tolerance: options.tolerance ?? defaultTolerance,
	};
	const nodes = editableNodes(page, ids);
	const box = movingBox(page, ids, nodes);
	if (!box || (delta.x === 0 && delta.y === 0)) return { delta, guides: [] };

	const moved = moveRect(box, delta);
	const movingIds = withContents(page, nodes);
	const still = Object.values(page.nodes).filter((node) => !movingIds.has(node.id));
	const centre = rectCentre(moved);
	const holders = containersFromTop(page).filter(
		(node) =>
			!movingIds.has(node.id) &&
			areaOf(node) > areaOf(moved) &&
			rectContainsPoint(nodeRect(node), centre),
	);
	const holderIds = new Set(holders.map((node) => node.id));
	const home = holders[0]?.id ?? null;
	const neighboursAlong = (axis: Axis): Neighbour[] =>
		still.map((node) => ({
			along: extentOf(node, axis),
			across: extentOf(node, axis === 'x' ? 'y' : 'x'),
			holds: holderIds.has(node.id),
			sibling: node.parentId === home,
		}));

	const [row, column] = [neighboursAlong('x'), neighboursAlong('y')];
	const [x, y] = [extentOf(moved, 'x'), extentOf(moved, 'y')];
	const nudge = {
		x: delta.x === 0 ? 0 : pull(x, y, row, settings),
		y: delta.y === 0 ? 0 : pull(y, x, column, settings),
	};
	const snapped = {
		x: tidyNumber(delta.x + nudge.x),
		y: tidyNumber(delta.y + nudge.y),
	};
	const final = moveRect(box, snapped);
	return {
		delta: snapped,
		guides: mergeGuides([
			...guidesFor('x', extentOf(final, 'x'), extentOf(final, 'y'), row),
			...guidesFor('y', extentOf(final, 'y'), extentOf(final, 'x'), column),
		]),
	};
}
