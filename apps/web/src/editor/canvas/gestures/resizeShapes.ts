import { getShape, isContainerShape } from '@chart/catalogue';
import {
	type Id,
	inflateRect,
	nodeRect,
	type Page,
	placeInContainers,
	rectCentre,
	rectContainsPoint,
	unionRects,
} from '@chart/diagram';
import { currentPage } from '../../state/EditorContext.ts';
import type { CanvasController } from '../CanvasController.ts';
import {
	type Handle,
	HandleCursors,
	resizeAroundContents,
	resizeRect,
	snapResize,
	snapTargets,
} from '../resize.ts';
import { selectedNodes } from '../selection.ts';
import { GridSize, Reach } from '../settings.ts';
import { type Gesture, type PointerInput, subtract } from './types.ts';

const smallest = { width: 20, height: 20 };
const neighbourhood = 600;

/** Puts loose shapes that a container now covers inside it. */
export function adoptContents(page: Page, containerId: Id): Page {
	const container = page.nodes[containerId];
	if (!container) return page;
	const covered = Object.values(page.nodes).filter(
		(node) =>
			node.id !== containerId &&
			node.parentId === container.parentId &&
			rectContainsPoint(nodeRect(container), rectCentre(nodeRect(node))),
	);
	return placeInContainers(
		page,
		covered.map((node) => node.id),
	);
}

export function resizeGesture(
	controller: CanvasController,
	start: PointerInput,
	handle: Handle,
): Gesture | null {
	const { editor, viewport } = controller.stores;
	const page = currentPage(editor.getState());
	const nodes = selectedNodes(editor.getState()).filter((node) => !node.locked);
	const from = unionRects(nodes.map(nodeRect));
	if (!from) return null;
	const ids = new Set(nodes.map((node) => node.id));
	const containers = nodes.filter((node) => isContainerShape(node.shape)).map((node) => node.id);
	const hasIcon = nodes.some((node) => getShape(node.shape).kind === 'icon');
	const targets = snapTargets(page, ids, inflateRect(from, neighbourhood));
	const smallestScale = Math.max(
		...nodes.flatMap((node) => [smallest.width / node.width, smallest.height / node.height]),
	);
	const minimum = {
		width: Math.min(from.width, from.width * smallestScale),
		height: Math.min(from.height, from.height * smallestScale),
	};
	return {
		name: 'resize',
		cursor: HandleCursors[handle],
		scrollsAtEdges: true,
		move(input) {
			const keepProportions = hasIcon || input.shift;
			const wanted = subtract(input.chart, start.chart);
			const { delta, guides } =
				input.ctrl || input.alt
					? { delta: wanted, guides: [] }
					: snapResize(from, handle, wanted, targets, {
							grid: GridSize,
							tolerance: Reach.snap / viewport.getState().viewport.zoom,
							keepProportions,
						});
			const to = resizeRect(from, handle, delta, { keepProportions, minimum });
			editor.actions.preview((current) =>
				containers.reduce(adoptContents, resizeAroundContents(current, ids, from, to)),
			);
			controller.ui.setState({ guides });
		},
		finish: () => editor.actions.commitPreview(),
		cancel: () => editor.actions.cancelPreview(),
	};
}
