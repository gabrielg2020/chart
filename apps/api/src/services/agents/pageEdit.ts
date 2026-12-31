import { findShape, isContainerShape, searchShapes } from '@chart/catalogue';
import {
	addEdge,
	alignNodes,
	ancestorIds,
	automaticEnd,
	type ChartEdge,
	type ChartNode,
	createEdge,
	createNode,
	distributeNodes,
	type EdgePatch,
	type Id,
	Limits,
	moveElements,
	type NodePatch,
	newId,
	newNodeSizeForText,
	nodeEndpoint,
	nodeSizeForText,
	type Page,
	patchEdges,
	patchNodes,
	removeElements,
	swapShape,
} from '@chart/diagram';
import { ServiceError } from '../../utils/errors.ts';
import type {
	Arrangement,
	LineChange,
	NewLine,
	NewShape,
	PageEdit,
	ShapeChange,
	ShapeStyleInput,
} from './input.ts';
import { fitAroundPlaced, placeShapes, settleShapes } from './placement.ts';

/** Lists everything wrong with a request at once, so it can be put right in one go. */
export class PageEditError extends ServiceError {
	constructor(public readonly problems: string[]) {
		super(
			`Refused an edit with ${problems.length} problems`,
			'INVALID_EDIT',
			400,
			problems.join('\n'),
		);
		this.name = 'PageEditError';
	}
}

export interface PageEditResult {
	page: Page;
	/** Ids of everything added, in the order it was given. */
	shapeIds: Id[];
	lineIds: Id[];
	/** Added without a position. */
	unplaced: Id[];
}

const suggestionCount = 3;

function unknownShape(shape: string): string {
	const words = shape.replace(/^[a-z]+\./, '').replaceAll(/[-_.]/g, ' ');
	const found = searchShapes(words, { limit: suggestionCount }).map((match) => match.id);
	const hint =
		found.length > 0 ? `Did you mean ${found.join(', ')}?` : 'Use search_shapes to find one.';
	return `There is no shape called "${shape}". ${hint}`;
}

function toStyle(style: ShapeStyleInput): NodePatch['style'] {
	const { align, ...rest } = style;
	return align === undefined ? rest : { ...rest, align: align === 'center' ? 'centre' : align };
}

function withoutNulls<Value extends object>(value: Value): Record<string, never> {
	return Object.fromEntries(
		Object.entries(value).filter(([, field]) => field !== null && field !== undefined),
	) as Record<string, never>;
}

/** The size a shape gets when nobody asks for one. */
function usualSize(node: ChartNode): { width: number; height: number } {
	const { width, height } = createNode({ shape: node.shape });
	return newNodeSizeForText({ ...node, width, height });
}

function hasUsualSize(node: ChartNode): boolean {
	const { width, height } = usualSize(node);
	return width === node.width && height === node.height;
}

/** Works through one request, noting problems instead of stopping at the first. */
class PageEditor {
	readonly problems: string[] = [];
	readonly shapeIds: Id[] = [];
	readonly lineIds: Id[] = [];
	readonly unplaced = new Set<Id>();
	private readonly positioned = new Set<Id>();

	constructor(public page: Page) {}

	private isTaken(id: Id): boolean {
		return id in this.page.nodes || id in this.page.edges;
	}

	private checkUnlocked(id: Id): boolean {
		if (!(this.page.nodes[id] ?? this.page.edges[id])?.locked) return true;
		this.problems.push(`"${id}" is locked by the owner, so it cannot be changed.`);
		return false;
	}

	remove(ids: Id[]): void {
		const known = ids.filter((id) => {
			if (this.isTaken(id)) return this.checkUnlocked(id);
			this.problems.push(`Cannot remove "${id}": nothing on this page has that id.`);
			return false;
		});
		this.page = removeElements(this.page, known);
	}

	addShape(shape: NewShape): void {
		if (!findShape(shape.shape)) {
			this.problems.push(unknownShape(shape.shape));
			return;
		}
		const id = shape.id ?? newId();
		if (this.isTaken(id)) {
			this.problems.push(`The id "${id}" is already used on this page. Choose another.`);
			return;
		}
		if (Object.keys(this.page.nodes).length >= Limits.nodesPerPage) {
			this.problems.push(`This page is full: it can hold ${Limits.nodesPerPage} shapes.`);
			return;
		}
		const { inside, style, properties, x, y, id: _id, ...fields } = shape;
		if ((x === undefined) !== (y === undefined)) {
			this.problems.push(`"${id}" needs both x and y, or neither to have it placed for you.`);
		}
		const top = Math.max(0, ...Object.values(this.page.nodes).map((node) => node.z));
		const node = createNode({
			...withoutNulls(fields),
			shape: shape.shape,
			id,
			x: x ?? 0,
			y: y ?? 0,
			z: top + 1,
			parentId: inside ?? null,
			style: withoutNulls(toStyle(style ?? {}) ?? {}),
			properties: withoutNulls(properties ?? {}),
		});
		// With a place of its own it keeps the usual width, or it could end up on top of a neighbour.
		const mayBeWider = x === undefined && shape.width === undefined;
		const fitted = mayBeWider ? newNodeSizeForText(node) : nodeSizeForText(node);
		node.width = shape.width ?? fitted.width;
		node.height = shape.height ?? fitted.height;
		this.page = { ...this.page, nodes: { ...this.page.nodes, [id]: node } };
		this.shapeIds.push(id);
		if (x === undefined || y === undefined) this.unplaced.add(id);
		else if (inside === undefined) this.positioned.add(id);
	}

	/** Containers may be listed after what goes in them, so this runs once every shape is known. */
	checkNewShapes(): void {
		for (const id of this.shapeIds) this.checkParent(id, this.page.nodes[id]?.parentId ?? null);
	}

	private checkParent(id: Id, parentId: Id | null): boolean {
		if (parentId === null) return true;
		const problem = this.parentProblem(id, parentId);
		if (problem) this.problems.push(`"${id}" cannot go inside "${parentId}"${problem}`);
		return problem === null;
	}

	private parentProblem(id: Id, parentId: Id): string | null {
		const parent = this.page.nodes[parentId];
		if (!parent) return ': there is no shape with that id.';
		if (!isContainerShape(parent.shape)) return `: ${parent.shape} is not a container.`;
		if (parentId === id || ancestorIds(this.page, parentId).includes(id)) {
			return ', because that is inside it.';
		}
		return null;
	}

	updateShape(change: ShapeChange): void {
		const node = this.page.nodes[change.id];
		if (!node) {
			this.problems.push(
				`Cannot change "${change.id}": there is no shape with that id on this page.`,
			);
			return;
		}
		if (!this.checkUnlocked(change.id)) return;
		if (change.shape !== undefined && !findShape(change.shape)) {
			this.problems.push(unknownShape(change.shape));
			return;
		}
		if (change.inside !== undefined && !this.checkParent(change.id, change.inside)) return;
		const { id, shape, x, y, inside, style, ...fields } = change;
		if (shape !== undefined) this.page = swapShape(this.page, [id], shape);
		const from = this.page.nodes[id] as ChartNode;
		if (x !== undefined || y !== undefined) {
			const delta = { x: (x ?? from.x) - from.x, y: (y ?? from.y) - from.y };
			this.page = moveElements(this.page, [id], delta);
			this.unplaced.delete(id);
			if (inside === undefined) this.positioned.add(id);
		}
		const patch: NodePatch = { ...fields };
		if (style) patch.style = toStyle(style);
		if (inside !== undefined) patch.parentId = inside;
		this.page = patchNodes(this.page, [id], patch);
		const changed = this.page.nodes[id];
		if (!changed || (change.text === undefined && change.shape === undefined)) return;
		const isOwnSize = change.width === undefined && change.height === undefined;
		const fitted = isOwnSize && hasUsualSize(node) ? usualSize(changed) : nodeSizeForText(changed);
		const size = { width: change.width ?? fitted.width, height: change.height ?? fitted.height };
		this.page = patchNodes(this.page, [id], size);
		// Its lines stay straight when it grows or shrinks around its middle.
		if (!isOwnSize || x !== undefined || y !== undefined || isContainerShape(changed.shape)) return;
		this.page = moveElements(this.page, [id], {
			x: (changed.width - size.width) / 2,
			y: (changed.height - size.height) / 2,
		});
	}

	private checkEnd(id: Id): boolean {
		if (id in this.page.nodes) return true;
		this.problems.push(`A line cannot join "${id}": there is no shape with that id on this page.`);
		return false;
	}

	addLine(line: NewLine): void {
		const id = line.id ?? newId();
		if (this.isTaken(id)) {
			this.problems.push(`The id "${id}" is already used on this page. Choose another.`);
			return;
		}
		const hasStart = this.checkEnd(line.from);
		if (!this.checkEnd(line.to) || !hasStart) return;
		if (Object.keys(this.page.edges).length >= Limits.edgesPerPage) {
			this.problems.push(`This page is full: it can hold ${Limits.edgesPerPage} lines.`);
			return;
		}
		const { from, to, fromSide, toSide, style, id: _id, ...fields } = line;
		this.page = addEdge(
			this.page,
			createEdge({
				...(withoutNulls(fields) as Partial<ChartEdge>),
				id,
				source: nodeEndpoint(from, fromSide),
				target: nodeEndpoint(to, toSide),
				style: withoutNulls(style ?? {}),
			}),
		);
		this.lineIds.push(id);
	}

	updateLine(change: LineChange): void {
		const edge = this.page.edges[change.id];
		if (!edge) {
			this.problems.push(
				`Cannot change "${change.id}": there is no line with that id on this page.`,
			);
			return;
		}
		if (!this.checkUnlocked(change.id)) return;
		const { id, from, to, fromSide, toSide, resetRoute, ...fields } = change;
		const hasStart = from === undefined || this.checkEnd(from);
		if (!(to === undefined || this.checkEnd(to)) || !hasStart) return;
		const source = resetRoute ? automaticEnd(edge.source) : edge.source;
		const target = resetRoute ? automaticEnd(edge.target) : edge.target;
		const patch: EdgePatch = {
			...(resetRoute ? { source, target, labelPosition: null } : {}),
			...fields,
		};
		if (from !== undefined) patch.source = nodeEndpoint(from, fromSide);
		else if (fromSide && source.type === 'node')
			patch.source = nodeEndpoint(source.nodeId, fromSide);
		if (to !== undefined) patch.target = nodeEndpoint(to, toSide);
		else if (toSide && target.type === 'node') patch.target = nodeEndpoint(target.nodeId, toSide);
		if (resetRoute || patch.source || patch.target) patch.waypoints = [];
		this.page = patchEdges(this.page, [id], patch);
	}

	arrange({ shapes, align, distribute }: Arrangement): void {
		const missing = shapes.filter((id) => !(id in this.page.nodes));
		for (const id of missing) {
			this.problems.push(`Cannot arrange "${id}": there is no shape with that id on this page.`);
		}
		if (missing.length > 0 || !shapes.every((id) => this.checkUnlocked(id))) return;
		if (align) {
			this.page = alignNodes(this.page, shapes, align === 'center' ? 'centre' : align);
		}
		if (distribute) this.page = distributeNodes(this.page, shapes, distribute);
	}

	throwProblems(): void {
		if (this.problems.length > 0) throw new PageEditError([...new Set(this.problems)]);
	}

	/** Finds a place for everything that was given none. */
	place(options: { placeNewShapes: boolean }): Id[] {
		this.page = fitAroundPlaced(this.page, this.unplaced);
		const free = [...this.positioned].filter(
			(id) => !isContainerShape(this.page.nodes[id]?.shape ?? ''),
		);
		this.page = settleShapes(this.page, free, this.unplaced);
		const unplaced = [...this.unplaced];
		if (options.placeNewShapes) this.page = placeShapes(this.page, unplaced);
		return unplaced;
	}
}

/**
 * Applies one request from an agent. Everything is checked before anything is kept, so a request
 * either works as a whole or changes nothing.
 */
export function editPage(
	page: Page,
	edit: PageEdit,
	options: { placeNewShapes: boolean },
): PageEditResult {
	const editor = new PageEditor(page);
	editor.remove(edit.remove);
	for (const shape of edit.addShapes) editor.addShape(shape);
	editor.checkNewShapes();
	for (const change of edit.updateShapes) editor.updateShape(change);
	for (const line of edit.addLines) editor.addLine(line);
	for (const change of edit.updateLines) editor.updateLine(change);
	editor.throwProblems();

	const unplaced = editor.place(options);
	for (const arrangement of edit.arrange) editor.arrange(arrangement);
	editor.throwProblems();
	return {
		page: editor.page,
		shapeIds: editor.shapeIds,
		lineIds: editor.lineIds,
		unplaced,
	};
}
