import { isContainerShape } from '@chart/catalogue';
import {
	type Guide,
	type Id,
	inflateRect,
	nodeOuterRect,
	nodeRect,
	type Page,
	type Point,
	patchNodes,
	type Rect,
	resizeNodes,
	unionRects,
} from '@chart/diagram';

export const Handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
export type Handle = (typeof Handles)[number];

export const HandleCursors: Record<Handle, string> = {
	nw: 'nwse-resize',
	n: 'ns-resize',
	ne: 'nesw-resize',
	e: 'ew-resize',
	se: 'nwse-resize',
	s: 'ns-resize',
	sw: 'nesw-resize',
	w: 'ew-resize',
};

interface Direction {
	x: -1 | 0 | 1;
	y: -1 | 0 | 1;
}

export function handleDirection(handle: Handle): Direction {
	return {
		x: handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0,
		y: handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0,
	};
}

export function handlePoint(rect: Rect, handle: Handle): Point {
	const { x, y } = handleDirection(handle);
	return {
		x: rect.x + (rect.width * (x + 1)) / 2,
		y: rect.y + (rect.height * (y + 1)) / 2,
	};
}

/** Handles with room between them on screen. Small shapes keep their corners. */
export function visibleHandles(size: { width: number; height: number }): Handle[] {
	const roomAcross = size.width >= 60;
	const roomDown = size.height >= 60;
	return Handles.filter((handle) => {
		const { x, y } = handleDirection(handle);
		if (x === 0) return roomAcross;
		if (y === 0) return roomDown;
		return true;
	});
}

export interface ResizeOptions {
	keepProportions: boolean;
	minimum: { width: number; height: number };
}

/** The box after dragging one handle, with the opposite side or corner staying where it is. */
export function resizeRect(
	from: Rect,
	handle: Handle,
	delta: Point,
	{ keepProportions, minimum }: ResizeOptions,
): Rect {
	const direction = handleDirection(handle);
	let width = Math.max(minimum.width, from.width + delta.x * direction.x);
	let height = Math.max(minimum.height, from.height + delta.y * direction.y);
	if (keepProportions) {
		const across = width / from.width;
		const down = height / from.height;
		const wanted = direction.x === 0 ? down : direction.y === 0 ? across : Math.max(across, down);
		const scale = Math.max(wanted, minimum.width / from.width, minimum.height / from.height);
		width = from.width * scale;
		height = from.height * scale;
	}
	const place = (start: number, before: number, after: number, side: -1 | 0 | 1): number => {
		if (side === 1) return start;
		return side === -1 ? start + before - after : start + (before - after) / 2;
	};
	return {
		x: place(from.x, from.width, width, direction.x),
		y: place(from.y, from.height, height, direction.y),
		width,
		height,
	};
}

export interface SnapTargets {
	x: { at: number; from: number; to: number }[];
	y: { at: number; from: number; to: number }[];
}

/** Edges and centres of the shapes that a resized side can line up with. */
export function snapTargets(page: Page, ignore: ReadonlySet<Id>, near: Rect): SnapTargets {
	const targets: SnapTargets = { x: [], y: [] };
	for (const node of Object.values(page.nodes)) {
		if (ignore.has(node.id)) continue;
		const rect = nodeRect(node);
		if (
			rect.x > near.x + near.width ||
			rect.y > near.y + near.height ||
			rect.x + rect.width < near.x ||
			rect.y + rect.height < near.y
		) {
			continue;
		}
		for (const part of [0, 0.5, 1]) {
			targets.x.push({ at: rect.x + rect.width * part, from: rect.y, to: rect.y + rect.height });
			targets.y.push({ at: rect.y + rect.height * part, from: rect.x, to: rect.x + rect.width });
		}
	}
	return targets;
}

function closest<Target extends { at: number }>(
	targets: Target[],
	value: number,
	tolerance: number,
): Target | null {
	let best: Target | null = null;
	for (const target of targets) {
		const distance = Math.abs(target.at - value);
		if (distance <= tolerance && (!best || distance < Math.abs(best.at - value))) best = target;
	}
	return best;
}

/** Nudges a drag so the moving side lines up with another shape, or else with the grid. */
export function snapResize(
	from: Rect,
	handle: Handle,
	delta: Point,
	targets: SnapTargets,
	options: { grid: number; tolerance: number; keepProportions: boolean },
): { delta: Point; guides: Guide[] } {
	const direction = handleDirection(handle);
	const corner = handlePoint(from, handle);
	const guides: Guide[] = [];
	const snapped = { ...delta };
	const axes = (['x', 'y'] as const).filter((axis) => direction[axis] !== 0);
	for (const axis of options.keepProportions ? axes.slice(0, 1) : axes) {
		const wanted = corner[axis] + delta[axis];
		const target = closest(targets[axis], wanted, options.tolerance);
		if (target) {
			snapped[axis] = target.at - corner[axis];
			const [start, end] =
				axis === 'x' ? [from.y, from.y + from.height] : [from.x, from.x + from.width];
			guides.push({
				axis,
				at: target.at,
				from: Math.min(target.from, start),
				to: Math.max(target.to, end),
			});
		} else {
			snapped[axis] = Math.round(wanted / options.grid) * options.grid - corner[axis];
		}
	}
	return { delta: snapped, guides };
}

const contentsPadding = 10;

/** The space that the contents of a container take up, or null when there is nothing to hold. */
export function contentsRect(page: Page, id: Id, ignore: ReadonlySet<Id>): Rect | null {
	const contents = Object.values(page.nodes).filter(
		(node) => node.parentId === id && !ignore.has(node.id),
	);
	const bounds = unionRects(contents.map(nodeOuterRect));
	return bounds && inflateRect(bounds, contentsPadding);
}

/**
 * Holds back the sides that moved past the contents. A side that was already too tight before the
 * drag stays where it was, so nothing jumps.
 */
export function keepAround(from: Rect, to: Rect, contents: Rect): Rect {
	const left = Math.min(to.x, Math.max(from.x, contents.x));
	const top = Math.min(to.y, Math.max(from.y, contents.y));
	const right = Math.max(
		to.x + to.width,
		Math.min(from.x + from.width, contents.x + contents.width),
	);
	const bottom = Math.max(
		to.y + to.height,
		Math.min(from.y + from.height, contents.y + contents.height),
	);
	return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Resizes shapes, stopping each container where it would cut into what it holds. */
export function resizeAroundContents(page: Page, ids: ReadonlySet<Id>, from: Rect, to: Rect): Page {
	let resized = resizeNodes(page, ids, from, to);
	for (const id of ids) {
		const before = page.nodes[id];
		const after = resized.nodes[id];
		if (!before || !after || !isContainerShape(before.shape)) continue;
		const contents = contentsRect(page, id, ids);
		if (!contents) continue;
		const rect = keepAround(nodeRect(before), nodeRect(after), contents);
		resized = patchNodes(resized, [id], rect);
	}
	return resized;
}
