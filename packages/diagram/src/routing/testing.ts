import { createEdge, createNode, createPage, nodeEndpoint } from '../model/create.ts';
import {
	type ChartEdge,
	type ChartNode,
	type Endpoint,
	Markers,
	type Page,
	type Point,
	RoutingStyles,
	Sides,
} from '../model/schema.ts';
import type { Box } from './box.ts';
import { solidOf } from './solids.ts';
import type { EdgeRoute, RouteMap } from './types.ts';

export type Layout = 'grid' | 'jitter' | 'random' | 'cluster';

const shapes = [
	'general.rectangle',
	'aws.lambda',
	'aws.s3',
	'general.decision',
	'general.ellipse',
	'general.database',
	'gcp.cloud-run',
];

export function seededRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
	};
}

export function box(id: string, x: number, y: number, more: Partial<ChartNode> = {}): ChartNode {
	return createNode({ id, shape: 'general.rectangle', x, y, width: 120, height: 60, ...more });
}

export function line(
	id: string,
	from: string,
	to: string,
	more: Partial<ChartEdge> = {},
): ChartEdge {
	return createEdge({ id, source: nodeEndpoint(from), target: nodeEndpoint(to), ...more });
}

export function pageOf(nodes: readonly ChartNode[], edges: readonly ChartEdge[]): Page {
	return createPage({
		id: 'page',
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	});
}

export function moveNode(page: Page, id: string, by: Point): Page {
	const node = page.nodes[id] as ChartNode;
	const moved = { ...node, x: node.x + by.x, y: node.y + by.y };
	return { ...page, nodes: { ...page.nodes, [id]: moved } };
}

export function routeOf(routes: RouteMap, id: string): EdgeRoute {
	return routes.get(id) as EdgeRoute;
}

/** A made-up page. The same seed always gives the same one. */
export function randomPage(seed: number, layout: Layout, nodeCount = 24, edgeCount = 34): Page {
	const random = seededRandom(seed);
	const between = (low: number, high: number): number => Math.round(low + random() * (high - low));
	const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)] as T;
	const columns = Math.ceil(Math.sqrt(nodeCount * 1.5));
	const nodes = Array.from({ length: nodeCount }, (_, index) => {
		let x = (index % columns) * 210;
		let y = Math.floor(index / columns) * 180;
		if (layout === 'jitter') {
			x += between(-30, 30);
			y += between(-25, 25);
		} else if (layout === 'random') {
			x = between(0, columns * 260);
			y = between(0, columns * 180);
		} else if (layout === 'cluster') {
			x = between(0, 1) * 900 + between(0, 600);
			y = between(0, 1) * 700 + between(0, 450);
		}
		const text = random() < 0.3 ? `Service ${index}\nsecond line` : `Service ${index}`;
		return createNode({ id: `n${index}`, shape: pick(shapes), x, y, text });
	});
	const containers = [0, 1, 2].map((index) =>
		createNode({
			id: `c${index}`,
			shape: pick(['aws.vpc', 'aws.region', 'general.container']),
			x: between(0, columns * 150),
			y: between(0, columns * 100),
			width: between(400, 1_100),
			height: between(300, 700),
			text: `Container ${index}`,
		}),
	);
	const edges = Array.from({ length: edgeCount }, (_, index) =>
		line(`e${index}`, `n${between(0, nodeCount - 1)}`, `n${between(0, nodeCount - 1)}`, {
			text: random() < 0.4 ? pick(['reads', 'writes to', 'every minute']) : '',
		}),
	);
	return pageOf([...nodes, ...containers], edges);
}

const wildShapes = [
	...shapes,
	'general.table',
	'general.person',
	'general.triangle',
	'general.cloud',
	'general.container',
	'general.lane-horizontal',
	'general.lane-vertical',
	'aws.vpc',
	'aws.region',
];

const furthest = 1_000_000;

/**
 * A page that nobody would draw but that is still valid: shapes on top of each other or touching,
 * of any size and anywhere, containers joined to what they hold, and lines from a shape to itself.
 */
export function wildPage(seed: number): Page {
	const random = seededRandom(seed);
	const between = (low: number, high: number): number => low + random() * (high - low);
	const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)] as T;
	const reach = pick([120, 500, 1_500, 4_000, furthest]);
	const isWhole = random() < 0.5;
	const place = (value: number): number => (isWhole ? Math.round(value) : value);
	const onPage = (value: number): number => Math.min(furthest, Math.max(-furthest, value));
	const nodes: ChartNode[] = [];
	const parents = new Map<ChartNode, ChartNode>();
	const count = Math.floor(between(1, pick([4, 12, 50])));
	for (let index = 0; index < count; index++) {
		const other = nodes.length > 0 ? pick(nodes) : null;
		const isExtreme = random() < 0.06;
		let width = isExtreme ? pick([1, 2, 6, 5_000, 100_000]) : place(between(20, 260));
		let height = isExtreme ? pick([1, 2, 6, 5_000, 100_000]) : place(between(20, 200));
		let x = place(between(-reach, reach));
		let y = place(between(-reach, reach));
		const relation = other ? random() : 1;
		if (other && relation < 0.12) {
			x = other.x + other.width + pick([0, 0, 1, 3]);
			y = other.y + pick([0, 0, 7]);
		} else if (other && relation < 0.24) {
			x = other.x + pick([0, 0, 5]);
			y = other.y + other.height + pick([0, 0, 2]);
		} else if (other && relation < 0.36) {
			x = other.x + between(-0.5, 0.9) * other.width;
			y = other.y + between(-0.5, 0.9) * other.height;
		} else if (other && relation < 0.42) {
			({ x, y, width, height } = other);
		} else if (other && relation < 0.6) {
			x = other.x + other.width * 0.2;
			y = other.y + other.height * 0.3;
			width = Math.max(1, other.width * 0.5);
			height = Math.max(1, other.height * 0.5);
		}
		const text = pick(['', 'Name', 'Two\nlines', 'A much longer name that has to wrap']);
		const parent = other && relation >= 0.42 && relation < 0.6 ? other : null;
		const node = createNode({
			id: `n${index}`,
			shape: pick(wildShapes),
			x: onPage(x),
			y: onPage(y),
			width,
			height,
			text,
			parentId: parent?.id ?? null,
		});
		nodes.push(node);
		if (parent) parents.set(node, parent);
	}
	const endpoint = (node: ChartNode): Endpoint =>
		random() < 0.08
			? { type: 'point', x: place(between(-reach, reach)), y: place(between(-reach, reach)) }
			: nodeEndpoint(
					node.id,
					random() < 0.5 ? 'auto' : pick(Sides),
					random() < 0.75 ? null : pick([0, 0.25, 0.5, 1]),
				);
	const edges = Array.from({ length: Math.floor(between(1, count * 2 + 2)) }, (_, index) => {
		const from = pick(nodes);
		const other = random();
		const to = other < 0.2 ? from : (other < 0.4 && parents.get(from)) || pick(nodes);
		const bends = random() < 0.12 ? Math.floor(between(1, 5)) : 0;
		return createEdge({
			id: `e${index}`,
			source: endpoint(from),
			target: endpoint(to),
			routing: random() < 0.75 ? 'orthogonal' : pick(RoutingStyles),
			startMarker: random() < 0.8 ? 'none' : pick(Markers),
			endMarker: random() < 0.6 ? 'arrow' : pick(Markers),
			text: pick(['', '', 'reads', 'a rather long text for a line']),
			labelPosition: random() < 0.9 ? null : random(),
			style: random() < 0.9 ? {} : { strokeWidth: pick([0.5, 20]) },
			waypoints: Array.from({ length: bends }, () => ({
				x: place(between(-reach, reach)),
				y: place(between(-reach, reach)),
			})),
		});
	});
	return pageOf(nodes, edges);
}

function contains(outer: Box, inner: Box): boolean {
	return (
		outer.left <= inner.left &&
		outer.right >= inner.right &&
		outer.top <= inner.top &&
		outer.bottom >= inner.bottom
	);
}

/** The shapes and texts that a line has no business running through. */
export function obstaclesFor(page: Page, edge: ChartEdge): Box[] {
	const ends = [edge.source, edge.target].flatMap((end) =>
		end.type === 'node' ? [solidOf(page.nodes[end.nodeId] as ChartNode)] : [],
	);
	return Object.values(page.nodes)
		.map(solidOf)
		.filter((solid) => !solid.isContainer && !ends.includes(solid))
		.filter((solid) => !ends.some((end) => contains(solid.rect, end.rect)))
		.flatMap((solid) => solid.bodies);
}

export function crossesBox(points: readonly Point[], { left, top, right, bottom }: Box): boolean {
	return points.slice(1).some((to, index) => {
		const from = points[index] as Point;
		return (
			Math.min(from.x, to.x) < right - 1 &&
			Math.max(from.x, to.x) > left + 1 &&
			Math.min(from.y, to.y) < bottom - 1 &&
			Math.max(from.y, to.y) > top + 1
		);
	});
}

export function isRightAngled(points: readonly Point[]): boolean {
	return points.slice(1).every((to, index) => {
		const from = points[index] as Point;
		return from.x === to.x || from.y === to.y;
	});
}
