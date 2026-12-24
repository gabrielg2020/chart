import { findShape } from '@chart/catalogue';
import { addNode, type ChartNode, createNode, type Guide } from '@chart/diagram';
import type { CanvasController } from './CanvasController.ts';
import { RestingUi } from './canvasUi.ts';
import { settleDrag } from './gestures/move.ts';
import { hasMod } from './shortcuts.ts';

/** Drag data type for a shape from the shape panel. The data is the shape's id. */
export const ShapeDragType = 'application/x-chart-shape';

/** Lets shapes be dragged in from the panel, drawn on the page at full size on the way. */
export function listenForShapeDrops(
	controller: CanvasController,
	element: HTMLElement,
): () => void {
	const listeners = new AbortController();
	const { signal } = listeners;
	const { editor } = controller.stores;
	const noPicture = document.createElement('canvas');
	let carried: { node: ChartNode } | null = null;
	let frame = 0;
	let isOver = false;

	const isShape = (event: DragEvent): boolean =>
		event.dataTransfer?.types.includes(ShapeDragType) === true && !editor.getState().readOnly;

	const show = (event: DragEvent): void => {
		if (!carried) return;
		const { node } = carried;
		const at = controller.toChart({ x: event.clientX, y: event.clientY });
		const wanted = { x: at.x - node.width / 2, y: at.y - node.height / 2 };
		let guides: readonly Guide[] = [];
		editor.actions.preview((page) => {
			const settled = settleDrag(addNode(page, node), new Set([node.id]), wanted, {
				straight: false,
				free: hasMod(event) || event.altKey,
				zoom: controller.zoom,
			});
			guides = settled.guides;
			const { x, y } = settled.delta;
			return controller.withShape(page, { ...node, x: Math.round(x), y: Math.round(y) });
		});
		controller.ui.setState({
			gesture: 'drop',
			guides,
			dropTarget: controller.page.nodes[node.id]?.parentId ?? null,
		});
	};

	const leave = (): void => {
		cancelAnimationFrame(frame);
		isOver = false;
		editor.actions.cancelPreview();
		controller.ui.setState(RestingUi);
	};

	window.addEventListener(
		'dragstart',
		(event) => {
			const shapeId = event.dataTransfer?.getData(ShapeDragType) ?? '';
			carried = findShape(shapeId) ? { node: createNode({ shape: shapeId }) } : null;
			// The page draws the shape itself, at full size and lined up with what is around it.
			if (carried) event.dataTransfer?.setDragImage(noPicture, 0, 0);
		},
		{ signal },
	);
	window.addEventListener(
		'dragover',
		(event) => {
			if (!carried) return;
			const at = { x: event.clientX, y: event.clientY };
			const isOutside = !(event.target instanceof Node && element.contains(event.target));
			controller.ui.setState({ carried: isOutside ? { shapeId: carried.node.shape, at } : null });
		},
		{ signal },
	);
	window.addEventListener(
		'dragend',
		() => {
			if (isOver) leave();
			carried = null;
			controller.ui.setState({ carried: null });
		},
		{ signal },
	);
	element.addEventListener(
		'dragenter',
		(event) => {
			if (isShape(event)) event.preventDefault();
		},
		{ signal },
	);
	element.addEventListener(
		'dragover',
		(event) => {
			if (!isShape(event)) return;
			event.preventDefault();
			if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
			isOver = true;
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => show(event));
		},
		{ signal },
	);
	element.addEventListener(
		'dragleave',
		(event) => {
			const goesTo = event.relatedTarget;
			if (isOver && !(goesTo instanceof Node && element.contains(goesTo))) leave();
		},
		{ signal },
	);
	element.addEventListener(
		'drop',
		(event) => {
			if (!isShape(event)) return;
			event.preventDefault();
			cancelAnimationFrame(frame);
			const shapeId = event.dataTransfer?.getData(ShapeDragType) ?? '';
			if (carried) {
				const { node } = carried;
				show(event);
				isOver = false;
				carried = null;
				editor.actions.commitPreview({ select: [node.id] });
				controller.ui.setState(RestingUi);
				controller.readyToType(node.id);
			} else if (findShape(shapeId)) {
				controller.addShape(shapeId, controller.toChart({ x: event.clientX, y: event.clientY }));
			}
		},
		{ signal },
	);
	return () => {
		cancelAnimationFrame(frame);
		listeners.abort();
	};
}
