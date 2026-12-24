import { getShape, isContainerShape } from '@chart/catalogue';
import { nodeRect } from '../geometry/bounds.ts';
import { edgeTextSize } from '../geometry/edgeText.ts';
import { isTextBelow } from '../geometry/nodeText.ts';
import { inflateRect, type Rect, rectCentre, rectContainsPoint } from '../geometry/rect.ts';
import { createEdge, createNode } from '../model/create.ts';
import type {
	ChartEdge,
	ChartNode,
	EdgeStyle,
	Endpoint,
	Id,
	Marker,
	Page,
	Point,
	RoutingStyle,
	Side,
} from '../model/schema.ts';
import { closestPointOnRoute } from '../routing/path.ts';
import { routePage } from '../routing/routePage.ts';
import type { EdgeRoute, RouteMap } from '../routing/types.ts';
import { LineHeight, measureText } from '../text/measure.ts';
import { readDrawioColour } from './colours.ts';
import type { DrawioCell } from './drawioFile.ts';
import {
	type Anchor,
	type EdgeCell,
	limitCoordinate,
	limitText,
	type NodeImport,
	readExtras,
	readLabel,
	readOpacity,
	readStrokeStyle,
} from './drawioNodes.ts';
import type { DrawioStyle } from './drawioStyle.ts';
import type { LabelText } from './htmlText.ts';
import type { IdPool } from './ids.ts';
import type { Warnings } from './warnings.ts';

/** How near a loose end has to be to a shape to count as touching it. */
const touching = 5;
const visibleEnd = 12;
const mostWaypoints = 200;
const noShift: Point = { x: 0, y: 0 };

interface EdgeLabel {
	label: LabelText;
	style: DrawioStyle;
	/** -1 at the source, 1 at the target, as draw.io counts. */
	along: number;
	/** How far off the line to its side, then a further shift. */
	aside: number;
	shift: Point;
}

/** Text whose place can only be worked out from the finished line. */
interface PendingLabel {
	edgeId: Id;
	label: EdgeLabel;
	isMain: boolean;
}

interface Place {
	side: Side;
	offset: number;
}

interface EndSource {
	anchor: Anchor | undefined;
	/** Where the end is when it is tied to nothing. */
	free: Point | null;
	style: DrawioStyle;
	prefix: 'exit' | 'entry';
	/** The first bend from this end. */
	bend: Point | null;
	/** Roughly where the other end is. */
	other: Point | null;
	isOrthogonal: boolean;
}

const orthogonalStyles: ReadonlySet<string> = new Set([
	'orthogonalEdgeStyle',
	'elbowEdgeStyle',
	'segmentEdgeStyle',
	'entityRelationEdgeStyle',
	'isometricEdgeStyle',
	'sideToSideEdgeStyle',
	'topToBottomEdgeStyle',
	'loopEdgeStyle',
]);

function readRouting(style: DrawioStyle): RoutingStyle {
	if (style.flag('curved')) return 'curved';
	const isOrthogonal = orthogonalStyles.has(style.get('edgeStyle') ?? '');
	return isOrthogonal && !style.flag('noEdgeStyle') ? 'orthogonal' : 'straight';
}

const markers: ReadonlyMap<string, readonly [filled: Marker, open: Marker]> = new Map<
	string,
	[Marker, Marker]
>([
	['classic', ['arrow', 'triangle']],
	['classicThin', ['arrow', 'triangle']],
	['block', ['arrow', 'triangle']],
	['blockThin', ['arrow', 'triangle']],
	['async', ['arrow', 'open-arrow']],
	['doubleBlock', ['arrow', 'triangle']],
	['open', ['open-arrow', 'open-arrow']],
	['openThin', ['open-arrow', 'open-arrow']],
	['openAsync', ['open-arrow', 'open-arrow']],
	['oval', ['circle', 'open-circle']],
	['circle', ['open-circle', 'open-circle']],
	['circlePlus', ['open-circle', 'open-circle']],
	['halfCircle', ['open-circle', 'open-circle']],
	['diamond', ['diamond', 'open-diamond']],
	['diamondThin', ['diamond', 'open-diamond']],
	['dash', ['one', 'one']],
	['cross', ['one', 'one']],
	['baseDash', ['one', 'one']],
	['ERone', ['one', 'one']],
	['ERmandOne', ['one', 'one']],
	['ERmany', ['many', 'many']],
	['ERoneToMany', ['one-or-many', 'one-or-many']],
	['ERzeroToOne', ['zero-or-one', 'zero-or-one']],
	['ERzeroToMany', ['zero-or-many', 'zero-or-many']],
]);

function readMarker(style: DrawioStyle, end: 'start' | 'end', warnings: Warnings): Marker {
	const name = style.get(`${end}Arrow`) || (end === 'end' ? 'classic' : 'none');
	if (name === 'none') return 'none';
	const pair = markers.get(name);
	if (!pair) {
		warnings.add('Some line endings have no match here and became plain arrows.');
		return 'arrow';
	}
	return pair[style.get(`${end}Fill`) === '0' ? 1 : 0];
}

function readEdgeStyle(source: DrawioStyle, main: EdgeLabel | undefined): EdgeStyle {
	const style: EdgeStyle = {};
	const stroke = readDrawioColour(source.get('strokeColor'), 'stroke');
	if (stroke) style.stroke = stroke;
	const width = source.number('strokeWidth');
	if (width !== undefined && width !== 1) style.strokeWidth = Math.min(20, Math.max(0.5, width));
	const strokeStyle = readStrokeStyle(source);
	if (strokeStyle) style.strokeStyle = strokeStyle;
	const opacity = readOpacity(source);
	if (opacity !== undefined) style.opacity = opacity;
	if (!main) return style;

	const { label } = main;
	const read = (key: string): string | undefined => main.style.get(key) ?? source.get(key);
	const textColour = readDrawioColour(label.colour ?? read('fontColor'), 'text');
	if (textColour) style.textColour = textColour;
	const fontSize = label.fontSize ?? Number.parseFloat(read('fontSize') ?? '');
	// 11 and 12 are what draw.io gives every line, so they say nothing.
	if (fontSize > 0 && fontSize !== 11 && fontSize !== 12) {
		style.fontSize = Math.min(200, Math.max(6, fontSize));
	}
	const fontStyle = Number.parseInt(read('fontStyle') ?? '0', 10);
	if (label.bold || (fontStyle & 1) === 1) style.bold = true;
	if (label.italic || (fontStyle & 2) === 2) style.italic = true;
	return style;
}

function readEdgeLabels(edge: DrawioCell, children: readonly DrawioCell[]): EdgeLabel[] {
	return [edge, ...children.filter((child) => child.isVisible)]
		.map((cell) => ({
			label: readLabel(cell),
			style: cell.style,
			along: Math.min(1, Math.max(-1, cell.geometry.x)),
			aside: cell.geometry.y,
			shift: cell.geometry.offset,
		}))
		.filter(({ label }) => label.text !== '');
}

/** Lines that may still be routed for one file, which gets slow when there are a great many. */
export interface RoutingBudget {
	lines: number;
}

const mostRoutedLines = 300;
const bendsPerLine = 10;

export class DrawioEdgeReader {
	readonly #nodes: ReadonlyMap<Id, ChartNode>;
	readonly #solidNodes: ChartNode[];
	readonly #pendingLabels: PendingLabel[] = [];

	constructor(
		private readonly imported: NodeImport,
		private readonly ids: IdPool,
		private readonly warnings: Warnings,
		private readonly budget: RoutingBudget,
	) {
		this.#nodes = new Map(imported.nodes.map((node) => [node.id, node]));
		this.#solidNodes = imported.nodes.filter((node) => !isContainerShape(node.shape));
	}

	read(): { edges: ChartEdge[]; nodes: ChartNode[] } {
		const edges = this.imported.edgeCells.flatMap((edgeCell) => this.#readEdge(edgeCell) ?? []);
		return this.#placeLabels([...this.imported.rules, ...edges]);
	}

	#readEdge({ cell, origin, order, isLocked }: EdgeCell): ChartEdge | null {
		const { style, geometry } = cell;
		const routing = readRouting(style);
		const isOrthogonal = routing === 'orthogonal';
		const waypoints = geometry.points
			.slice(0, mostWaypoints)
			.map((point) => movePoint(point, origin))
			.filter((point, index, all) => index === 0 || !isSamePoint(point, all[index - 1] as Point));
		const freeSource = geometry.source && movePoint(geometry.source, origin);
		const freeTarget = geometry.target && movePoint(geometry.target, origin);
		const sourceAnchor = this.#anchorOf(cell.sourceId);
		const targetAnchor = this.#anchorOf(cell.targetId);
		const source = this.#readEnd({
			anchor: sourceAnchor,
			free: freeSource,
			style,
			prefix: 'exit',
			bend: waypoints[0] ?? null,
			other: targetAnchor ? rectCentre(targetAnchor.rect) : freeTarget,
			isOrthogonal,
		});
		const target = this.#readEnd({
			anchor: targetAnchor,
			free: freeTarget,
			style,
			prefix: 'entry',
			bend: waypoints.at(-1) ?? null,
			other: sourceAnchor ? rectCentre(sourceAnchor.rect) : freeSource,
			isOrthogonal,
		});
		if (!source || !target) {
			this.warnings.add('Lines without both ends were left out.');
			return null;
		}
		const isDot = source.type === 'point' && target.type === 'point' && isSamePoint(source, target);
		if (isDot && waypoints.length === 0) return null;

		const labels = readEdgeLabels(cell, this.imported.edgeLabels.get(cell.id) ?? []);
		const main = labels.reduce<EdgeLabel | undefined>(
			(best, next) => (!best || Math.abs(next.along) < Math.abs(best.along) ? next : best),
			undefined,
		);
		const edge = createEdge({
			id: this.ids.take(cell.id),
			source,
			target,
			routing,
			waypoints: isOrthogonal ? this.#squareBends(source, waypoints, target) : waypoints,
			text: main ? limitText(main.label.text, this.warnings) : '',
			startMarker: readMarker(style, 'start', this.warnings),
			endMarker: readMarker(style, 'end', this.warnings),
			z: order,
			locked: isLocked,
			style: readEdgeStyle(style, main),
			...readExtras(cell),
		});
		for (const label of labels) {
			const isMain = label === main;
			const isMoved = label.along !== 0 || label.aside !== 0 || !isSamePoint(label.shift, noShift);
			if (!isMain || isMoved) this.#pendingLabels.push({ edgeId: edge.id, label, isMain });
		}
		return edge;
	}

	#anchorOf(cellId: string | null): Anchor | undefined {
		return cellId === null ? undefined : this.imported.anchors.get(cellId);
	}

	#readEnd(end: EndSource): Endpoint | null {
		const { anchor, free, style, prefix, bend, other } = end;
		if (!anchor) return free && this.#looseEnd(free);
		const { rect } = anchor;
		const node = anchor.nodeId === null ? undefined : this.#nodes.get(anchor.nodeId);
		const x = style.number(`${prefix}X`);
		const y = style.number(`${prefix}Y`);
		const shares =
			x === undefined || y === undefined
				? null
				: {
						x: x + (style.number(`${prefix}Dx`) ?? 0) / rect.width,
						y: y + (style.number(`${prefix}Dy`) ?? 0) / rect.height,
					};
		if (!node) {
			// Tied to a group, which has no outline of its own here.
			const towards = shares
				? { x: rect.x + shares.x * rect.width, y: rect.y + shares.y * rect.height }
				: (bend ?? other ?? rectCentre(rect));
			return {
				type: 'point',
				x: limitCoordinate(Math.min(rect.x + rect.width, Math.max(rect.x, towards.x))),
				y: limitCoordinate(Math.min(rect.y + rect.height, Math.max(rect.y, towards.y))),
			};
		}
		const place =
			(shares && placeFromShares(shares.x, shares.y)) ??
			(bend && end.isOrthogonal ? placeFacing(rect, bend) : null);
		if (node.shape === 'general.table' && rect.height < node.height) {
			return rowEnd(node, rect, place, other);
		}
		return {
			type: 'node',
			nodeId: node.id,
			side: place?.side ?? 'auto',
			offset: place ? toThousandth(place.offset) : null,
		};
	}

	/** Ties an end that stops right at a shape to it, because that is surely what was meant. */
	#looseEnd(point: Point): Endpoint {
		let best: (Place & { nodeId: Id; distance: number }) | null = null;
		for (const node of this.#solidNodes) {
			const rect = nodeRect(node);
			if (!rectContainsPoint(inflateRect(rect, touching), point)) continue;
			const across = clampShare((point.x - rect.x) / rect.width);
			const down = clampShare((point.y - rect.y) / rect.height);
			const places: (Place & { distance: number })[] = [
				{ side: 'left', offset: down, distance: Math.abs(point.x - rect.x) },
				{ side: 'right', offset: down, distance: Math.abs(point.x - rect.x - rect.width) },
				{ side: 'top', offset: across, distance: Math.abs(point.y - rect.y) },
				{ side: 'bottom', offset: across, distance: Math.abs(point.y - rect.y - rect.height) },
			];
			for (const place of places) {
				if (place.distance > touching || (best && place.distance >= best.distance)) continue;
				best = { ...place, nodeId: node.id };
			}
		}
		if (!best) return { type: 'point', x: point.x, y: point.y };
		this.warnings.add('Lines that stopped right at a shape without being tied to it now are.');
		return {
			type: 'node',
			nodeId: best.nodeId,
			side: best.side,
			offset: toThousandth(best.offset),
		};
	}

	/**
	 * Lines up the first and last bend with the ends of the line. In the file they are often a unit
	 * off, or right on the edge of a shape, and either would show as a small step.
	 */
	#squareBends(source: Endpoint, waypoints: readonly Point[], target: Endpoint): Point[] {
		const bends = waypoints.map((point) => ({ ...point }));
		const square = (
			endpoint: Endpoint,
			nearest: () => Point | undefined,
			drop: () => void,
		): void => {
			const end = this.#endPoint(endpoint);
			if (!end || endpoint.type !== 'node') return;
			for (let bend = nearest(); bend && distance(bend, end) <= touching; bend = nearest()) drop();
			const bend = nearest();
			if (!bend) return;
			const axis = endpoint.side === 'left' || endpoint.side === 'right' ? 'y' : 'x';
			if (Math.abs(bend[axis] - end[axis]) <= touching) bend[axis] = end[axis];
		};
		square(
			source,
			() => bends[0],
			() => bends.shift(),
		);
		square(
			target,
			() => bends.at(-1),
			() => bends.pop(),
		);
		return this.#neededBends(source, bends, target);
	}

	/** Leaves out bends on a straight run, which draw.io keeps after a line has been moved about. */
	#neededBends(source: Endpoint, bends: readonly Point[], target: Endpoint): Point[] {
		const end = this.#endPoint(target);
		const kept: Point[] = [];
		let before = this.#endPoint(source);
		for (const [index, point] of bends.entries()) {
			const after = bends[index + 1] ?? end;
			if (before && after && isOnStraightRun(before, point, after)) continue;
			kept.push(point);
			before = point;
		}
		return kept;
	}

	/** Where an end is drawn, when that is settled before the line is routed. */
	#endPoint(endpoint: Endpoint): Point | null {
		if (endpoint.type === 'point') return { x: endpoint.x, y: endpoint.y };
		const node = this.#nodes.get(endpoint.nodeId);
		if (!node || endpoint.side === 'auto') return null;
		const offset = endpoint.offset ?? 0.5;
		const isUpright = endpoint.side === 'left' || endpoint.side === 'right';
		const across = isUpright ? (endpoint.side === 'left' ? 0 : 1) : offset;
		const down = isUpright ? offset : endpoint.side === 'top' ? 0 : 1;
		return { x: node.x + node.width * across, y: node.y + node.height * down };
	}

	#placeLabels(edges: ChartEdge[]): { edges: ChartEdge[]; nodes: ChartNode[] } {
		const { nodes } = this.imported;
		if (this.#pendingLabels.length === 0) return { edges, nodes };
		const page: Page = {
			id: 'import',
			name: 'import',
			nodes: Object.fromEntries(this.#nodes),
			edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
		};
		const routes = this.#routes(page);
		const positions = new Map<Id, number>();
		const texts: ChartNode[] = [];
		for (const { edgeId, label, isMain } of this.#pendingLabels) {
			const edge = page.edges[edgeId];
			if (!edge) continue;
			const route = routes?.get(edgeId);
			const points = route ? this.#drawnPoints(edge, route) : this.#roughPoints(edge);
			const share = (label.along + 1) / 2;
			const { point, along } = pointAlong(points, share);
			const place = {
				x: point.x + along.y * label.aside + label.shift.x,
				y: point.y - along.x * label.aside + label.shift.y,
			};
			if (isMain) {
				const position = route ? closestPointOnRoute(route, place).position : share;
				const drawn = route?.points ?? points;
				if (hasRoomAt(edge, drawn, position, along)) positions.set(edgeId, toThousandth(position));
			} else texts.push(this.#sideText(label, place, edge.z));
		}
		return {
			edges: edges.map((edge) => {
				const labelPosition = positions.get(edge.id);
				return labelPosition === undefined ? edge : { ...edge, labelPosition };
			}),
			nodes: [...nodes, ...texts],
		};
	}

	/** The lines as they will be drawn, or null when there are too many to work that out here. */
	#routes(page: Page): RouteMap | null {
		const edges = Object.values(page.edges);
		const bends = edges.reduce((sum, edge) => sum + edge.waypoints.length, 0);
		const size = edges.length + Math.ceil(bends / bendsPerLine);
		if (size > Math.min(mostRoutedLines, this.budget.lines)) return null;
		this.budget.lines -= size;
		return routePage(page);
	}

	/** Straight from bend to bend, which is near enough to put text by. */
	#roughPoints(edge: ChartEdge): Point[] {
		const pointOf = (end: Endpoint): Point => {
			const node = end.type === 'node' ? this.#nodes.get(end.nodeId) : undefined;
			return this.#endPoint(end) ?? (node ? rectCentre(nodeRect(node)) : noShift);
		};
		return [pointOf(edge.source), ...edge.waypoints, pointOf(edge.target)];
	}

	/** The line as draw.io had it, running up to an icon through the text underneath. */
	#drawnPoints(edge: ChartEdge, route: EdgeRoute): Point[] {
		const points = route.points.map((point) => ({ ...point }));
		const stretch = (endpoint: Endpoint, side: Side | null, point: Point | undefined): void => {
			if (endpoint.type !== 'node' || side !== 'bottom' || !point) return;
			const node = this.#nodes.get(endpoint.nodeId);
			if (node && isTextBelow(getShape(node.shape))) point.y = node.y + node.height;
		};
		stretch(edge.source, route.sourceSide, points[0]);
		stretch(edge.target, route.targetSide, points.at(-1));
		return points;
	}

	/** A second piece of text on a line, such as `0..*` at one end, becomes text of its own. */
	#sideText({ label, style }: EdgeLabel, centre: Point, z: number): ChartNode {
		const fontSize = Math.min(200, Math.max(6, label.fontSize ?? style.number('fontSize') ?? 12));
		const font = { fontSize, bold: label.bold, italic: label.italic };
		const lines = label.text.split('\n');
		const width = Math.ceil(Math.max(...lines.map((line) => measureText(line, font)))) + 10;
		const height = Math.ceil(lines.length * fontSize * LineHeight) + 6;
		return createNode({
			id: this.ids.take(''),
			shape: 'general.text',
			x: limitCoordinate(centre.x - width / 2),
			y: limitCoordinate(centre.y - height / 2),
			width,
			height,
			text: limitText(label.text, this.warnings),
			z,
			style: {
				fontSize,
				align: 'centre',
				...(label.bold ? { bold: true } : {}),
				...(label.italic ? { italic: true } : {}),
			},
		});
	}
}

function movePoint(point: Point, by: Point): Point {
	return { x: limitCoordinate(point.x + by.x), y: limitCoordinate(point.y + by.y) };
}

function isSamePoint(a: Point, b: Point): boolean {
	return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
}

function distance(a: Point, b: Point): number {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Whether both ends of the line still show with its text there. Short lines have it in the middle. */
function hasRoomAt(
	edge: ChartEdge,
	points: readonly Point[],
	position: number,
	along: Point,
): boolean {
	const length = points
		.slice(1)
		.reduce((sum, point, index) => sum + distance(points[index] as Point, point), 0);
	const { width, height } = edgeTextSize(edge);
	const half = Math.abs(along.x) > Math.abs(along.y) ? width / 2 : height / 2;
	return Math.min(position, 1 - position) * length - half >= visibleEnd;
}

function toThousandth(value: number): number {
	return Math.round(value * 1_000) / 1_000;
}

function clampShare(value: number): number {
	return Math.min(1, Math.max(0, value));
}

/** A point part of the way along a line, and the direction the line runs in there. */
function pointAlong(points: readonly Point[], share: number): { point: Point; along: Point } {
	const lengths = points.slice(1).map((point, index) => {
		const before = points[index] as Point;
		return Math.hypot(point.x - before.x, point.y - before.y);
	});
	let left = lengths.reduce((sum, length) => sum + length, 0) * share;
	for (const [index, length] of lengths.entries()) {
		if (left <= length && length > 0) {
			const from = points[index] as Point;
			const to = points[index + 1] as Point;
			const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
			return { point: { x: from.x + along.x * left, y: from.y + along.y * left }, along };
		}
		left -= length;
	}
	return { point: points.at(-1) ?? noShift, along: { x: 1, y: 0 } };
}

/** The place on a shape's edge for a point given as shares of its width and height. */
function placeFromShares(x: number, y: number): Place | null {
	const choices: (Place & { distance: number })[] = [
		{ side: 'left', offset: y, distance: x },
		{ side: 'right', offset: y, distance: 1 - x },
		{ side: 'top', offset: x, distance: y },
		{ side: 'bottom', offset: x, distance: 1 - y },
	];
	const best = choices.reduce((least, next) =>
		next.distance < least.distance - 1e-6 ? next : least,
	);
	// The middle of a shape is how draw.io says that any side will do.
	if (best.distance >= 0.499) return null;
	return { side: best.side, offset: clampShare(best.offset) };
}

/** The place a line leaves from to run straight to its first bend. */
function placeFacing(rect: Rect, bend: Point): Place | null {
	const x = (bend.x - rect.x) / rect.width;
	const y = (bend.y - rect.y) / rect.height;
	const isBeside = y >= 0 && y <= 1;
	const isAboveOrBelow = x >= 0 && x <= 1;
	if (isBeside === isAboveOrBelow) return null;
	if (isBeside) return { side: x < 0 ? 'left' : 'right', offset: y };
	return { side: y < 0 ? 'top' : 'bottom', offset: x };
}

function isOnStraightRun(before: Point, point: Point, after: Point): boolean {
	const isBetween = (a: number, value: number, b: number): boolean =>
		value >= Math.min(a, b) - 0.5 && value <= Math.max(a, b) + 0.5;
	const isFlat = Math.abs(before.y - point.y) < 0.5 && Math.abs(point.y - after.y) < 0.5;
	const isUpright = Math.abs(before.x - point.x) < 0.5 && Math.abs(point.x - after.x) < 0.5;
	return (
		(isFlat && isBetween(before.x, point.x, after.x)) ||
		(isUpright && isBetween(before.y, point.y, after.y))
	);
}

/** An end tied to one row of a table goes beside that row, not just anywhere on the table. */
function rowEnd(node: ChartNode, row: Rect, place: Place | null, other: Point | null): Endpoint {
	const given = place?.side === 'left' || place?.side === 'right' ? place : null;
	const nearSide: Side = (other?.x ?? 0) < row.x + row.width / 2 ? 'left' : 'right';
	const y = row.y + row.height * (given?.offset ?? 0.5);
	return {
		type: 'node',
		nodeId: node.id,
		side: given?.side ?? nearSide,
		offset: toThousandth(clampShare((y - node.y) / node.height)),
	};
}
