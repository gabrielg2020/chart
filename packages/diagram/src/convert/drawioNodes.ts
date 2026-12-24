import { getShape, type ShapeDefinition } from '@chart/catalogue';
import { settleNodes } from '../edit/nesting.ts';
import { nodeRect } from '../geometry/bounds.ts';
import { defaultFontSize, isTextBelow, nodeTextLayout } from '../geometry/nodeText.ts';
import { type Rect, rectContainsRect } from '../geometry/rect.ts';
import { createEdge, createNode, newId } from '../model/create.ts';
import { nodeDepth } from '../model/hierarchy.ts';
import {
	type ChartEdge,
	type ChartNode,
	type Id,
	Limits,
	LinkSchema,
	type NodeStyle,
	type Page,
	type Point,
} from '../model/schema.ts';
import { measureText } from '../text/measure.ts';
import { ConversionError } from './ConversionError.ts';
import { readDrawioColour } from './colours.ts';
import type { DrawioCell } from './drawioFile.ts';
import { matchDrawioShape, matchPlainFrame, type ShapeMatch } from './drawioShapes.ts';
import type { DrawioStyle } from './drawioStyle.ts';
import { htmlToText, type LabelText } from './htmlText.ts';
import type { IdPool } from './ids.ts';
import type { Warnings } from './warnings.ts';

/** What a line in the file can be tied to, and where that was on the page. */
export interface Anchor {
	nodeId: Id | null;
	rect: Rect;
}

export interface EdgeCell {
	cell: DrawioCell;
	/** What its points are measured from. */
	origin: Point;
	order: number;
	isLocked: boolean;
}

export interface NodeImport {
	nodes: ChartNode[];
	/** Vertices that draw.io uses as rules across the page. */
	rules: ChartEdge[];
	/** By cell id. */
	anchors: ReadonlyMap<string, Anchor>;
	edgeCells: EdgeCell[];
	/** Text that belongs to a line, by the cell id of the line. */
	edgeLabels: ReadonlyMap<string, DrawioCell[]>;
}

interface Draft {
	node: ChartNode;
	cell: DrawioCell;
	label: LabelText;
	isContainer: boolean;
	/** A plain box that becomes a container if it turns out to hold something. */
	canContain: boolean;
}

interface Visit {
	cell: DrawioCell;
	/** How many shapes it is inside. */
	depth: number;
	origin: Point;
	containerId: Id | null;
	groupId: Id | null;
	isLocked: boolean;
}

const drawioFontSize = 12;
const mostLabelCharacters = 200_000;
const smallestSize = 1;
const mostDepth = 50;

export function readLabel(cell: DrawioCell): LabelText {
	const { value, style } = cell;
	if (style.get('html') === '1' || style.is('edgeLabel')) {
		return htmlToText(value.slice(0, mostLabelCharacters));
	}
	return {
		text: value.trim(),
		bold: false,
		italic: false,
		colour: null,
		fontSize: null,
		align: null,
		hasRule: false,
	};
}

export function limitText(text: string, warnings: Warnings): string {
	if (text.length <= Limits.textLength) return text;
	warnings.add(`Text longer than ${Limits.textLength} characters was cut short.`);
	return text.slice(0, Limits.textLength);
}

/** Link and notes, which shapes and lines share. */
export function readExtras(cell: DrawioCell): Pick<ChartNode, 'link' | 'notes'> {
	const link = LinkSchema.safeParse(cell.link.trim());
	return {
		link: link.success ? link.data : null,
		notes: htmlToText(cell.tooltip.slice(0, mostLabelCharacters)).text.slice(0, Limits.notesLength),
	};
}

export function readStrokeStyle(style: DrawioStyle): 'dashed' | 'dotted' | undefined {
	if (!style.flag('dashed')) return undefined;
	const firstDash = Number.parseFloat(style.get('dashPattern') ?? '');
	return firstDash <= 2 ? 'dotted' : 'dashed';
}

export function readOpacity(style: DrawioStyle): number | undefined {
	const opacity = style.number('opacity');
	return opacity === undefined || opacity >= 100 ? undefined : Math.max(0, opacity) / 100;
}

function roundTo(value: number, digits: number): number {
	const scale = 10 ** digits;
	return Math.round(value * scale) / scale || 0;
}

export function limitCoordinate(value: number): number {
	return roundTo(Math.min(1_000_000, Math.max(-1_000_000, value)), 2);
}

function limitSize(value: number): number {
	return roundTo(Math.min(100_000, Math.max(smallestSize, value)), 2);
}

/** Walks the cells of one page from the outside in and turns the shapes into nodes. */
export class DrawioNodeReader {
	readonly #drafts: Draft[] = [];
	readonly #rules: ChartEdge[] = [];
	readonly #anchors = new Map<string, Anchor>();
	readonly #edgeCells: EdgeCell[] = [];
	readonly #edgeLabels = new Map<string, DrawioCell[]>();
	readonly #children = new Map<string, DrawioCell[]>();
	readonly #visited = new Set<string>();
	#order = 0;

	constructor(
		private readonly cells: DrawioCell[],
		private readonly ids: IdPool,
		private readonly warnings: Warnings,
	) {}

	read(): NodeImport {
		const byId = new Map(this.cells.map((cell) => [cell.id, cell]));
		for (const cell of this.cells) {
			const siblings = this.#children.get(cell.parentId);
			if (siblings) siblings.push(cell);
			else this.#children.set(cell.parentId, [cell]);
		}
		const start = {
			depth: 0,
			origin: { x: 0, y: 0 },
			containerId: null,
			groupId: null,
			isLocked: false,
		};
		const roots = this.cells.filter((cell) => !byId.has(cell.parentId));
		// Cells whose parents go round in a circle have no root, so they are picked up at the end.
		for (const cell of [...roots, ...this.cells]) this.#walk({ cell, ...start });

		this.#promoteFrames();
		return {
			nodes: this.#settle(),
			rules: this.#rules,
			anchors: this.#anchors,
			edgeCells: this.#edgeCells,
			edgeLabels: this.#edgeLabels,
		};
	}

	#walk(start: Visit): void {
		const pending = [start];
		while (pending.length > 0) {
			const visit = pending.pop() as Visit;
			if (this.#visited.has(visit.cell.id)) continue;
			this.#visited.add(visit.cell.id);
			// Pushed in reverse so that the first child is taken next, which is the order they are drawn.
			pending.push(...this.#visit(visit).reverse());
		}
	}

	#childrenOf(cell: DrawioCell): DrawioCell[] {
		return this.#children.get(cell.id) ?? [];
	}

	#vertexChildren(cell: DrawioCell): DrawioCell[] {
		return this.#childrenOf(cell).filter((child) => child.kind === 'vertex' && child.isVisible);
	}

	#visit(visit: Visit): Visit[] {
		const { cell } = visit;
		if (visit.depth > mostDepth) throw nestedTooDeeply();
		if (!cell.isVisible) {
			this.warnings.add('Hidden layers and shapes were left out.');
			return [];
		}
		const isLocked = visit.isLocked || cell.style.flag('locked');
		if (cell.kind === 'layer') {
			return this.#childrenOf(cell).map((child) => ({ ...visit, cell: child, isLocked }));
		}
		if (cell.kind === 'edge') {
			this.#edgeCells.push({ cell, origin: visit.origin, order: this.#nextOrder(), isLocked });
			const labels = this.#childrenOf(cell).filter((child) => child.kind === 'vertex');
			this.#edgeLabels.set(cell.id, labels);
			for (const label of labels) this.#visited.add(label.id);
			return [];
		}
		return this.#visitVertex({ ...visit, isLocked });
	}

	#visitVertex(visit: Visit): Visit[] {
		const { cell, isLocked } = visit;
		const rect = this.#absoluteRect(cell, visit.origin);
		const children = this.#vertexChildren(cell);
		const inside = { depth: visit.depth + 1, origin: { x: rect.x, y: rect.y }, isLocked };
		const allChildren = this.#childrenOf(cell);

		if (cell.style.shape === 'group' && children.length > 0) {
			const groupId = visit.groupId ?? newId();
			this.#anchors.set(cell.id, { nodeId: null, rect });
			return allChildren.map((child) => ({
				cell: child,
				...inside,
				containerId: visit.containerId,
				groupId,
			}));
		}
		if (cell.style.shape === 'line') {
			this.#addRule(cell, rect, visit);
			return [];
		}
		const rows = this.#tableRows(cell);
		if (rows) {
			this.#addTable(cell, rect, rows, visit);
			return [];
		}
		const icon = this.#cardIcon(cell, children);
		if (icon) {
			this.#addCard(cell, icon, rect, visit);
			return [];
		}

		const isContainer = this.#isContainerCell(cell, children);
		const draft = this.#addNode(cell, rect, visit, isContainer);
		if (draft.isContainer) {
			return allChildren.map((child) => ({
				cell: child,
				...inside,
				containerId: draft.node.id,
				groupId: null,
			}));
		}
		// Shapes stuck to one that cannot hold anything still move together.
		const hasParts = children.length > 0;
		const groupId = visit.groupId ?? (hasParts ? newId() : null);
		draft.node.groupId = groupId;
		return allChildren.map((child) => ({
			cell: child,
			...inside,
			containerId: visit.containerId,
			groupId,
		}));
	}

	#nextOrder(): number {
		this.#order += 1;
		return this.#order;
	}

	#absoluteRect(cell: DrawioCell, origin: Point): Rect {
		const { geometry, style } = cell;
		let { x, y, width, height } = geometry;
		if (geometry.isRelative) {
			const parent = this.#anchors.get(cell.parentId)?.rect;
			x *= parent?.width ?? 0;
			y *= parent?.height ?? 0;
		}
		x += geometry.isRelative ? geometry.offset.x : 0;
		y += geometry.isRelative ? geometry.offset.y : 0;
		const turn = (((style.number('rotation') ?? 0) % 360) + 360) % 360;
		if (turn === 90 || turn === 270) {
			x += (width - height) / 2;
			y += (height - width) / 2;
			[width, height] = [height, width];
		} else if (turn !== 0 && turn !== 180) {
			this.warnings.add('Shapes turned at an angle are shown upright.');
		}
		return {
			x: limitCoordinate(origin.x + x),
			y: limitCoordinate(origin.y + y),
			width: limitSize(width),
			height: limitSize(height),
		};
	}

	#isContainerCell(cell: DrawioCell, children: DrawioCell[]): boolean {
		const name = cell.style.shape;
		if (name === 'swimlane' || name === 'table' || name === 'tableRow') return true;
		const { shapeId } = matchDrawioShape(cell.style, '');
		if (getShape(shapeId).kind === 'container') return true;
		return children.length > 0 && isPlainBox(shapeId);
	}

	#addNode(cell: DrawioCell, rect: Rect, visit: Visit, isContainer: boolean): Draft {
		const label = readLabel(cell);
		const match = isContainer
			? matchContainer(cell.style, label.text)
			: matchDrawioShape(cell.style, label.text);
		if (match.unknownName) this.warnings.addUnknownShape(match.unknownName);
		const draft: Draft = {
			node: createNode({
				id: this.ids.take(cell.id),
				shape: match.shapeId,
				...rect,
				text: limitText(label.text, this.warnings),
				parentId: visit.containerId,
				groupId: visit.groupId,
				z: this.#nextOrder(),
				locked: visit.isLocked,
				...readExtras(cell),
				properties: this.#readData(cell),
			}),
			cell,
			label,
			isContainer,
			canContain: !isContainer && isPlainBox(match.shapeId) && !match.unknownName,
		};
		this.#applyLook(draft, match);
		this.#drafts.push(draft);
		this.#anchors.set(cell.id, { nodeId: draft.node.id, rect });
		return draft;
	}

	#readData(cell: DrawioCell): Record<string, string> {
		const entries = [...cell.data]
			.filter(([name]) => name.length <= 100 && !(name in Object.prototype))
			.slice(0, Limits.properties)
			.map(([name, value]) => [name, value.slice(0, 2_000)]);
		if (entries.length < cell.data.size) {
			this.warnings.add('Some of the data attached to shapes was left out.');
		}
		return Object.fromEntries(entries);
	}

	#applyLook(draft: Draft, match: ShapeMatch): void {
		const { node, cell, label } = draft;
		const shape = getShape(match.shapeId);
		node.style = readNodeStyle(cell.style, label, shape, match.stock);
		if (shape.kind === 'shape' && shape.geometry === 'text') fitText(node, cell.style);
		Object.assign(node.style, readPlacement(node, cell.style, label));
		if (!node.style.fontSize && needsSmallerText(node, shape)) {
			node.style.fontSize = drawioFontSize;
		}
	}

	#addRule(cell: DrawioCell, rect: Rect, visit: Visit): void {
		const middle = rect.y + rect.height / 2;
		const stroke = readDrawioColour(cell.style.get('strokeColor'), 'stroke');
		const strokeStyle = readStrokeStyle(cell.style);
		this.#anchors.set(cell.id, { nodeId: null, rect });
		this.#rules.push(
			createEdge({
				id: this.ids.take(cell.id),
				source: { type: 'point', x: rect.x, y: middle },
				target: { type: 'point', x: rect.x + rect.width, y: middle },
				routing: 'straight',
				endMarker: 'none',
				z: this.#nextOrder(),
				locked: visit.isLocked,
				style: { ...(stroke ? { stroke } : {}), ...(strokeStyle ? { strokeStyle } : {}) },
			}),
		);
	}

	/** The rows of an entity, a class or a list, or null for anything else. */
	#tableRows(cell: DrawioCell): { cell: DrawioCell; text: string }[] | null {
		const { style } = cell;
		const rows = this.#vertexChildren(cell);
		if (style.shape === 'table') {
			const isGrid = rows.every(
				(row) =>
					row.style.shape === 'tableRow' &&
					this.#vertexChildren(row).every((part) => this.#vertexChildren(part).length === 0),
			);
			const isLanes = rows.some((row) =>
				this.#vertexChildren(row).some((part) => part.style.shape === 'swimlane'),
			);
			if (!isGrid || isLanes) return null;
			return rows.map((row) => ({
				cell: row,
				text: this.#vertexChildren(row)
					.map((part) => oneLine(readLabel(part).text))
					.filter(Boolean)
					.join(' '),
			}));
		}
		const isList = style.shape === 'swimlane' && style.get('childLayout') === 'stackLayout';
		if (!isList || !rows.every((row) => this.#isListRow(row))) return null;
		return rows.map((row) => ({
			cell: row,
			text: row.style.shape === 'line' ? tableDivider : readLabel(row).text,
		}));
	}

	#isListRow(row: DrawioCell): boolean {
		return (
			['', 'text', 'line', 'partialRectangle'].includes(row.style.shape) &&
			this.#vertexChildren(row).length === 0
		);
	}

	#addTable(
		cell: DrawioCell,
		rect: Rect,
		rows: { cell: DrawioCell; text: string }[],
		visit: Visit,
	): void {
		const title = readLabel(cell);
		const text = [oneLine(title.text), ...rows.map((row) => row.text)].join('\n');
		const node = createNode({
			id: this.ids.take(cell.id),
			shape: 'general.table',
			...rect,
			text: limitText(text, this.warnings),
			parentId: visit.containerId,
			groupId: visit.groupId,
			z: this.#nextOrder(),
			locked: visit.isLocked,
			...readExtras(cell),
			properties: this.#readData(cell),
		});
		const { fill, stroke, textColour } = readNodeStyle(cell.style, title, getShape(node.shape));
		node.style = {
			...(fill && fill !== 'none' ? { fill } : {}),
			...(stroke ? { stroke } : {}),
			...(textColour ? { textColour } : {}),
			align: 'centre',
		};
		this.#drafts.push({ node, cell, label: title, isContainer: false, canContain: false });
		this.#anchors.set(cell.id, { nodeId: node.id, rect });
		for (const row of rows) {
			const { x, y, width, height } = row.cell.geometry;
			const rowRect = { x: rect.x + x, y: rect.y + y, width: width || rect.width, height };
			this.#consume(row.cell, node.id, rowRect);
		}
	}

	/** Ties a cell and all its contents to the node that now stands for them. */
	#consume(cell: DrawioCell, nodeId: Id, rect: Rect): void {
		const pending = [cell];
		while (pending.length > 0) {
			const next = pending.pop() as DrawioCell;
			if (this.#visited.has(next.id) && next !== cell) continue;
			this.#visited.add(next.id);
			this.#anchors.set(next.id, { nodeId, rect });
			pending.push(...this.#vertexChildren(next));
		}
	}

	/** The picture on a Google Cloud product card: a small white box with one icon in it. */
	#cardIcon(cell: DrawioCell, children: DrawioCell[]): DrawioCell | null {
		const [icon] = children;
		if (!icon || children.length !== 1 || cell.geometry.height > 120) return null;
		const isCard = isPlainBox(matchDrawioShape(cell.style, '').shapeId);
		if (!isCard || (!icon.style.flag('part') && !icon.geometry.isRelative)) return null;
		const { shapeId } = matchDrawioShape(icon.style, readLabel(icon).text);
		return getShape(shapeId).kind === 'icon' ? icon : null;
	}

	#addCard(card: DrawioCell, icon: DrawioCell, rect: Rect, visit: Visit): void {
		const labels = [readLabel(card).text, readLabel(icon).text].filter(Boolean);
		const match = matchDrawioShape(icon.style, readLabel(icon).text);
		const size = Math.min(48, rect.width, rect.height);
		const node = createNode({
			id: this.ids.take(card.id),
			shape: match.shapeId,
			x: limitCoordinate(rect.x + (rect.width - size) / 2),
			y: rect.y,
			width: size,
			height: size,
			text: limitText(labels.join('\n'), this.warnings),
			parentId: visit.containerId,
			groupId: visit.groupId,
			z: this.#nextOrder(),
			locked: visit.isLocked,
			...readExtras(card),
			properties: this.#readData(card),
		});
		this.#drafts.push({
			node,
			cell: card,
			label: readLabel(card),
			isContainer: false,
			canContain: false,
		});
		this.#anchors.set(card.id, { nodeId: node.id, rect });
		this.#consume(icon, node.id, rect);
	}

	/** Many diagrams draw a frame as a plain box behind other shapes, tied to none of them. */
	#promoteFrames(): void {
		const candidates = this.#drafts.filter((draft) => draft.canContain && looksLikeFrame(draft));
		for (const draft of candidates) {
			const frame = nodeRect(draft.node);
			// Sizes first, because there can be millions of pairs and most fail there.
			const largest = frame.width * frame.height * 0.9;
			const holdsSomething = this.#drafts.some(
				({ node }) =>
					node !== draft.node &&
					node.width * node.height < largest &&
					rectContainsRect(frame, node) &&
					getShape(node.shape).kind !== 'container',
			);
			if (!holdsSomething) continue;
			const match = matchPlainFrame(draft.cell.style, draft.cell.style.flag('dashed'));
			draft.node.shape = match.shapeId;
			draft.isContainer = true;
			this.#applyLook(draft, match);
		}
	}

	/** A frame drawn around shapes that belong to the same container has them inside it. */
	#adoptSiblings(): void {
		const area = ({ width, height }: ChartNode): number => width * height;
		const siblings = this.#drafts.map(({ node }) => ({ node, parentId: node.parentId }));
		const frames = siblings
			.filter(({ node }) => getShape(node.shape).kind === 'container')
			.sort((a, b) => area(a.node) - area(b.node));
		for (const { node, parentId } of siblings) {
			if (parentId === null || node.groupId !== null) continue;
			const frame = frames.find(
				(other) =>
					other.parentId === parentId &&
					area(other.node) > area(node) &&
					rectContainsRect(nodeRect(other.node), nodeRect(node)),
			);
			if (frame) node.parentId = frame.node.id;
		}
	}

	/** Puts every shape that the file ties to nothing into the frame it sits in. */
	#settle(): ChartNode[] {
		this.#adoptSiblings();
		const nodes = this.#drafts.map((draft) => draft.node);
		const page: Page = {
			id: 'import',
			name: 'import',
			nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
			edges: {},
		};
		const loose = nodes.filter((node) => node.parentId === null);
		const settled = settleNodes(page, loose);
		if (nodes.some((node) => nodeDepth(settled, node.id) > mostDepth)) throw nestedTooDeeply();
		return Object.values(settled.nodes);
	}
}

const tableDivider = '---';

function nestedTooDeeply(): ConversionError {
	return new ConversionError(
		`Shapes are nested more than ${mostDepth} deep`,
		'DRAWIO_TOO_LARGE',
		`Shapes in this draw.io file are nested more than ${mostDepth} deep, which is too deep to read.`,
	);
}

function oneLine(text: string): string {
	return text
		.split('\n')
		.map((line) => line.trim())
		.join(' ');
}

function isPlainBox(shapeId: string): boolean {
	return shapeId === 'general.rectangle' || shapeId === 'general.rounded';
}

function looksLikeFrame({ cell, node }: Draft): boolean {
	const { style } = cell;
	return (
		style.get('verticalAlign') === 'top' ||
		style.get('fillColor') === 'none' ||
		style.flag('container') ||
		node.text === ''
	);
}

function matchContainer(style: DrawioStyle, label: string): ShapeMatch {
	if (style.shape === 'swimlane' || style.shape === 'tableRow') {
		const isSideways = style.get('horizontal') === '0' || style.shape === 'tableRow';
		return { shapeId: isSideways ? 'general.lane-horizontal' : 'general.lane-vertical' };
	}
	const match = matchDrawioShape(style, label);
	if (getShape(match.shapeId).kind === 'container') return match;
	return matchPlainFrame(style, style.flag('dashed'));
}

function readNodeStyle(
	source: DrawioStyle,
	label: LabelText,
	shape: ShapeDefinition,
	stock?: ReadonlySet<string>,
): NodeStyle {
	const style: NodeStyle = {};
	const fontStyle = source.number('fontStyle') ?? 0;
	if (shape.kind !== 'icon') {
		const fill = readDrawioColour(source.get('fillColor'), 'fill', { stock });
		const stroke = readDrawioColour(source.get('strokeColor'), 'stroke', { stock });
		// Frames have no fill of their own, and text has neither, so saying so again adds nothing.
		const isBare = shape.kind === 'container' || shape.id === 'general.text';
		if (fill && !(fill === 'none' && isBare)) style.fill = fill;
		if (stroke && !(stroke === 'none' && shape.id === 'general.text')) style.stroke = stroke;
		const strokeWidth = source.number('strokeWidth');
		if (strokeWidth !== undefined && strokeWidth !== 1) {
			style.strokeWidth = Math.min(20, Math.max(0, strokeWidth));
		}
		const strokeStyle = readStrokeStyle(source);
		const usual = shape.kind === 'container' ? shape.strokeStyle : 'solid';
		if ((strokeStyle ?? 'solid') !== usual) style.strokeStyle = strokeStyle ?? 'solid';
	}
	const textColour = readDrawioColour(label.colour ?? source.get('fontColor'), 'text', { stock });
	if (textColour) style.textColour = textColour;
	const fontSize = label.fontSize ?? source.number('fontSize') ?? drawioFontSize;
	if (fontSize !== drawioFontSize || shape.id === 'general.text') {
		style.fontSize = Math.min(200, Math.max(6, fontSize));
	}
	if ((label.bold || (fontStyle & 1) === 1) && shape.kind !== 'container') style.bold = true;
	if (label.italic || (fontStyle & 2) === 2) style.italic = true;
	const opacity = readOpacity(source);
	if (opacity !== undefined) style.opacity = opacity;
	const arc = source.number('arcSize');
	if (shape.id === 'general.rounded' && arc !== undefined) {
		style.cornerRadius = source.flag('absoluteArcSize') ? Math.min(200, Math.max(0, arc / 2)) : 12;
	}
	return style;
}

const alignments = { left: 'left', center: 'centre', right: 'right' } as const;
const verticalAlignments = { top: 'top', middle: 'middle', bottom: 'bottom' } as const;
const anchorNames = { left: 'start', centre: 'middle', right: 'end' } as const;

/** Where the text goes, but only when that is not where the shape would put it anyway. */
function readPlacement(node: ChartNode, source: DrawioStyle, label: LabelText): NodeStyle {
	const shape = getShape(node.shape);
	if (isTextBelow(shape) || node.text === '') return {};
	const placement: NodeStyle = {};
	const usual = nodeTextLayout({ ...node });
	const align = alignments[(label.align ?? source.get('align')) as keyof typeof alignments];
	const wanted = align ?? 'centre';
	if (anchorNames[wanted] !== usual.anchor) placement.align = wanted;
	if (shape.kind === 'container') return placement;
	const vertical =
		verticalAlignments[source.get('verticalAlign') as keyof typeof verticalAlignments] ?? 'middle';
	if (vertical !== usual.verticalAlign) placement.verticalAlign = vertical;
	return placement;
}

/** Free text has no box to keep to, so its node grows until no line has to break. */
function fitText(node: ChartNode, source: DrawioStyle): void {
	if (source.get('whiteSpace') === 'wrap' || node.text === '') return;
	const { font, area } = nodeTextLayout({ ...node });
	const widest = Math.max(...node.text.split('\n').map((line) => measureText(line, font)));
	const missing = Math.ceil(widest - area.width) + 1;
	if (missing <= 0) return;
	const share = { left: 0, center: 0.5, right: 1 }[source.get('align') ?? 'left'] ?? 0;
	node.x = limitCoordinate(node.x - missing * share);
	node.width = limitSize(node.width + missing);
}

/** The file was drawn with smaller letters than ours, so some text would not fit or would wrap. */
function needsSmallerText(node: ChartNode, shape: ShapeDefinition): boolean {
	if (shape.kind === 'container' || node.text === '') return false;
	if (defaultFontSize(shape) <= drawioFontSize) return false;
	if (isTextBelow(shape)) {
		const smaller = { ...node, style: { ...node.style, fontSize: drawioFontSize } };
		return nodeTextLayout(smaller).lines.length < nodeTextLayout({ ...node }).lines.length;
	}
	const { covers, area } = nodeTextLayout({ ...node });
	return covers !== null && covers.height > area.height + 1;
}
