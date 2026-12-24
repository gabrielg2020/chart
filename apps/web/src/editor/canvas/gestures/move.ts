import {
	copyElements,
	type Guide,
	type Id,
	moveElements,
	type Page,
	type Pasted,
	type Point,
	pasteElements,
	placeInContainers,
	snapMove,
} from '@chart/diagram';
import { currentPage } from '../../state/EditorContext.ts';
import type { CanvasController } from '../CanvasController.ts';
import { GridSize, Reach } from '../settings.ts';
import { type Gesture, type PointerInput, subtract } from './types.ts';

export interface DragModifiers {
	/** Keeps to whichever axis has moved further. */
	straight: boolean;
	/** Turns grid and guides off. */
	free: boolean;
	zoom: number;
}

/** Where a drag ends up after keeping straight and lining up with whatever is near. */
export function settleDrag(
	page: Page,
	ids: ReadonlySet<Id>,
	wanted: Point,
	{ straight, free, zoom }: DragModifiers,
): { delta: Point; guides: Guide[] } {
	const locked = !straight ? null : Math.abs(wanted.x) >= Math.abs(wanted.y) ? 'y' : 'x';
	const delta = locked ? { ...wanted, [locked]: 0 } : wanted;
	if (free) return { delta, guides: [] };
	const snapped = snapMove(page, ids, delta, { grid: GridSize, tolerance: Reach.snap / zoom });
	if (!locked) return snapped;
	return {
		delta: { ...snapped.delta, [locked]: 0 },
		guides: snapped.guides.filter((guide) => guide.axis !== locked),
	};
}

interface Copies extends Pick<Pasted, 'ids' | 'outermost'> {
	add: (page: Page) => Page;
}

/** Adds copies once, up front, so that they keep their ids for the whole drag. */
function prepareCopies(page: Page, ids: Iterable<Id>): Copies {
	const pasted = pasteElements(page, copyElements(page, ids), { offset: { x: 0, y: 0 } });
	const nodes = pasted.ids.flatMap((id) => pasted.page.nodes[id] ?? []);
	const edges = pasted.ids.flatMap((id) => pasted.page.edges[id] ?? []);
	return {
		ids: pasted.ids,
		outermost: pasted.outermost,
		add: (current) => ({
			...current,
			nodes: { ...current.nodes, ...Object.fromEntries(nodes.map((node) => [node.id, node])) },
			edges: { ...current.edges, ...Object.fromEntries(edges.map((edge) => [edge.id, edge])) },
		}),
	};
}

/** The container that shapes sit in, when all the outermost ones share it. */
function sharedParent(page: Page, ids: ReadonlySet<Id>): Id | null {
	const parents = new Set<Id | null>();
	for (const id of ids) {
		const node = page.nodes[id];
		if (node && !(node.parentId !== null && ids.has(node.parentId))) parents.add(node.parentId);
	}
	const [parent] = parents;
	return parents.size === 1 && parent !== undefined ? parent : null;
}

export function moveGesture(controller: CanvasController, start: PointerInput): Gesture {
	const { editor, viewport } = controller.stores;
	const state = editor.getState();
	const copies = start.alt ? prepareCopies(currentPage(state), state.selection) : null;
	const page = copies ? copies.add(currentPage(state)) : currentPage(state);
	const ids: ReadonlySet<Id> = new Set(copies?.ids ?? state.selection);
	return {
		name: 'move',
		cursor: copies ? 'copy' : 'move',
		scrollsAtEdges: true,
		move(input) {
			const { delta, guides } = settleDrag(page, ids, subtract(input.chart, start.chart), {
				straight: input.shift,
				free: input.ctrl || (input.alt && !copies),
				zoom: viewport.getState().viewport.zoom,
			});
			editor.actions.preview((current) => {
				const base = copies ? copies.add(current) : current;
				return placeInContainers(moveElements(base, ids, delta), ids);
			});
			controller.ui.setState({
				guides,
				dropTarget: sharedParent(currentPage(editor.getState()), ids),
			});
		},
		finish: () => editor.actions.commitPreview(copies ? { select: copies.outermost } : {}),
		cancel: () => editor.actions.cancelPreview(),
	};
}
