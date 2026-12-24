import type { ChartEdge, ChartNode, Page, Point } from '../model/schema.ts';
import type { EdgeRoute, RouteMap } from '../routing/types.ts';
import { edgeTextLayout } from './edgeText.ts';
import { nodeTextLayout } from './nodeText.ts';
import { inflateRect, type Rect, unionRects } from './rect.ts';

/** Room for the widest marker, on either side of its line. */
const markerReach = 8;

export function nodeRect(node: ChartNode): Rect {
	return { x: node.x, y: node.y, width: node.width, height: node.height };
}

/** The node with the text under it, for icons and people. */
export function nodeOuterRect(node: ChartNode): Rect {
	const rect = nodeRect(node);
	const { isBelow, covers } = nodeTextLayout(node);
	return isBelow && covers ? (unionRects([rect, covers]) as Rect) : rect;
}

/** Everything a node draws, with text that runs over its edges. */
export function nodeDrawnRect(node: ChartNode): Rect {
	const rect = inflateRect(nodeRect(node), (node.style.strokeWidth ?? 1.5) / 2);
	const { covers } = nodeTextLayout(node);
	return covers ? (unionRects([rect, covers]) as Rect) : rect;
}

function pointsRect(points: Point[]): Rect | null {
	return unionRects(points.map((point) => ({ ...point, width: 0, height: 0 })));
}

/** Every coordinate in the path. The control points of a curve always enclose it. */
function pathPoints(path: string): Point[] {
	const numbers = (path.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
	return Array.from({ length: Math.floor(numbers.length / 2) }, (_, index) => ({
		x: numbers[index * 2] as number,
		y: numbers[index * 2 + 1] as number,
	}));
}

function hasOnlyPointPairs(path: string): boolean {
	return !/[^MLCQSTZ\d\s.,e+-]/.test(path);
}

export function edgeDrawnRect(edge: ChartEdge, route: EdgeRoute): Rect | null {
	const points = hasOnlyPointPairs(route.path)
		? [...route.points, ...pathPoints(route.path)]
		: route.points;
	const line = pointsRect(points);
	const label = edgeTextLayout(edge, route).covers;
	const reach = Math.max(markerReach, edge.style.strokeWidth ?? 0);
	const rects = [line && inflateRect(line, reach), label].filter((rect) => rect !== null);
	return unionRects(rects);
}

function unroutedEdgeRect(edge: ChartEdge): Rect | null {
	const ends = [edge.source, edge.target].filter((end) => end.type === 'point');
	return pointsRect([...ends.map(({ x, y }) => ({ x, y })), ...edge.waypoints]);
}

/** Everything drawn on the page. Lines count in full only when their routes are given. */
export function pageBounds(page: Page, routes?: RouteMap): Rect | null {
	const nodes = Object.values(page.nodes).map(nodeDrawnRect);
	const edges = Object.values(page.edges).map((edge) => {
		const route = routes?.get(edge.id);
		return route ? edgeDrawnRect(edge, route) : unroutedEdgeRect(edge);
	});
	return unionRects([...nodes, ...edges.filter((rect) => rect !== null)]);
}
