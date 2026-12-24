import { isContainerShape } from '@chart/catalogue';
import {
	ancestorIds,
	type ChartEdge,
	type ChartNode,
	type EdgeRoute,
	type Id,
	inflateRect,
	nodeOuterRect,
	nodeRect,
	type Page,
	type Point,
	type Rect,
	rectContainsPoint,
	type Side,
	Sides,
	unionRects,
} from '@chart/diagram';
import type { EditorState } from '../state/editorStore.ts';
import { connectionPoint } from './connect.ts';
import { type Handle, handlePoint, visibleHandles } from './resize.ts';
import { selectedEdges, selectedNodes } from './selection.ts';
import { ConnectionPointGap } from './settings.ts';

function distance(a: Point, b: Point): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

function near(a: Point, b: Point, reach: number): boolean {
	return distance(a, b) <= reach;
}

/** The box with resize handles, around every selected shape that can be resized. */
export function resizeBox(state: EditorState): Rect | null {
	if (state.readOnly) return null;
	return unionRects(
		selectedNodes(state)
			.filter((node) => !node.locked)
			.map(nodeRect),
	);
}

/**
 * `reach` is in chart units, like the box. Within the box it is cut short, so that a small shape
 * can still be picked up by its middle.
 */
export function resizeHandleAt(
	box: Rect,
	point: Point,
	zoom: number,
	reach: number,
): Handle | null {
	const isInside = rectContainsPoint(box, point);
	const reachable = visibleHandles({ width: box.width * zoom, height: box.height * zoom })
		.map((handle) => ({ handle, at: handlePoint(box, handle) }))
		.filter(
			({ at }) =>
				near(at, point, reach) &&
				!(
					isInside &&
					(Math.abs(at.x - point.x) > box.width / 4 || Math.abs(at.y - point.y) > box.height / 4)
				),
		)
		.sort((a, b) => distance(a.at, point) - distance(b.at, point));
	return reachable[0]?.handle ?? null;
}

/** The one selected line whose ends and bends can be dragged. */
export function editableEdge(state: EditorState): ChartEdge | null {
	const [edge] = selectedEdges(state);
	return edge && state.selection.size === 1 && !edge.locked && !state.readOnly ? edge : null;
}

export function edgeEndAt(
	route: EdgeRoute,
	point: Point,
	reach: number,
): 'source' | 'target' | null {
	const first = route.points[0];
	const last = route.points.at(-1);
	if (last && near(last, point, reach)) return 'target';
	return first && near(first, point, reach) ? 'source' : null;
}

/** Sides of a shape with room for a connection point: any but those that would lie on a shape. */
export function openSides(page: Page, node: ChartNode, zoom: number): Side[] {
	const others = Object.values(page.nodes).filter(
		(other) => other.id !== node.id && !isContainerShape(other.shape),
	);
	return Sides.filter((side) => {
		const point = connectionPoint(node, side, zoom);
		return !others.some(
			(other) =>
				rectContainsPoint(nodeRect(other), point) &&
				!rectContainsPoint(nodeRect(other), {
					x: node.x + node.width / 2,
					y: node.y + node.height / 2,
				}),
		);
	});
}

export function connectionSideAt(
	page: Page,
	node: ChartNode,
	point: Point,
	zoom: number,
	reach: number,
): Side | null {
	return (
		openSides(page, node, zoom).find((side) =>
			near(connectionPoint(node, side, zoom), point, reach),
		) ?? null
	);
}

export interface ConnectableOptions {
	page: Page;
	/** The shape whose connection points are showing now. */
	showing: Id | null;
	/** What the pointer is on. */
	hovered: Id | null;
	point: Point;
	zoom: number;
	/** Around a connection point, in chart units. */
	reach: number;
}

/**
 * The shape to show connection points for. A shape keeps them while the pointer is on its way to
 * one, even where that crosses the border of a container around or beside it.
 */
export function connectableAt(options: ConnectableOptions): Id | null {
	const { page, showing, hovered, point, zoom, reach } = options;
	const candidate = showing === null ? undefined : page.nodes[showing];
	const around = ConnectionPointGap / zoom + reach;
	const current =
		candidate && rectContainsPoint(inflateRect(nodeOuterRect(candidate), around), point)
			? candidate
			: null;
	const under = hovered === null ? undefined : page.nodes[hovered];
	if (!under || !current) return under?.id ?? current?.id ?? null;
	if (isContainerShape(under.shape)) {
		return ancestorIds(page, under.id).includes(current.id) ? under.id : current.id;
	}
	const isOnlyOnLabel = !rectContainsPoint(nodeRect(under), point);
	return isOnlyOnLabel && connectionSideAt(page, current, point, zoom, reach)
		? current.id
		: under.id;
}
