import {
	addEdge,
	type ChartEdge,
	closestPointOnRoute,
	createEdge,
	type EdgeRoute,
	type Endpoint,
	type Id,
	moveSegment,
	newId,
	type Page,
	type Point,
	patchEdges,
} from '@chart/diagram';
import { currentPage } from '../../state/EditorContext.ts';
import type { CanvasController } from '../CanvasController.ts';
import { type Attachment, addConnectedShape, attachmentAt } from '../connect.ts';
import { GridSize } from '../settings.ts';
import { distanceBetween, type Gesture, type PointerInput, subtract } from './types.ts';

function putEdge(page: Page, edge: ChartEdge): Page {
	return { ...page, edges: { ...page.edges, [edge.id]: edge } };
}

function isSameShape(a: Endpoint, b: Endpoint): boolean {
	return a.type === 'node' && b.type === 'node' && a.nodeId === b.nodeId;
}

/** A line may loop back to its own shape, but only on purpose: to another side of it. */
function canJoin(source: Endpoint, target: Endpoint): boolean {
	if (!isSameShape(source, target)) return true;
	return (
		source.type === 'node' &&
		target.type === 'node' &&
		target.side !== 'auto' &&
		target.side !== source.side
	);
}

const shortestLoose = 12;

/** Draws a new line from one end that is already decided. */
export function drawLineGesture(
	controller: CanvasController,
	start: PointerInput,
	source: Endpoint,
): Gesture {
	const { editor, viewport } = controller.stores;
	const id = newId();
	let attachment: Attachment = { endpoint: source, target: null };

	const attach = (input: PointerInput): Attachment => {
		const page = currentPage(editor.getState());
		const found = attachmentAt(page, input.chart, viewport.getState().viewport.zoom);
		if (canJoin(source, found.endpoint)) return found;
		return { endpoint: { type: 'point', ...input.chart }, target: null };
	};

	return {
		name: 'line',
		cursor: 'crosshair',
		scrollsAtEdges: true,
		move(input) {
			attachment = attach(input);
			const edge = createEdge({ id, source, target: attachment.endpoint });
			editor.actions.preview((page) => addEdge(page, edge));
			controller.ui.setState({ connectTarget: attachment.target });
		},
		finish(input) {
			editor.actions.setTool('select');
			if (attachment.endpoint.type === 'node') {
				editor.actions.commitPreview({ select: [id] });
				return;
			}
			const tooShort = distanceBetween(input.screen, start.screen) < shortestLoose;
			const backOnSource = source.type === 'node' && isOver(controller, source.nodeId, input.chart);
			if (tooShort || backOnSource) {
				editor.actions.cancelPreview();
			} else if (source.type === 'point') {
				editor.actions.commitPreview({ select: [id] });
			} else {
				offerShape(controller, source, id, input.chart);
			}
		},
		cancel: () => editor.actions.cancelPreview(),
	};
}

function isOver(controller: CanvasController, nodeId: Id, point: Point): boolean {
	const page = currentPage(controller.stores.editor.getState());
	const { target } = attachmentAt(page, point, controller.stores.viewport.getState().viewport.zoom);
	return target?.nodeId === nodeId;
}

/** Leaves the line hanging while a shape is chosen for its loose end. */
function offerShape(controller: CanvasController, source: Endpoint, edgeId: Id, at: Point): void {
	const { actions } = controller.stores.editor;
	const from = source.type === 'node' ? controller.page.nodes[source.nodeId]?.shape : undefined;
	controller.openPicker(at, {
		from,
		onPick: (shapeId) => {
			const node = newId();
			actions.change(
				(page) => addConnectedShape(page, source, at, shapeId, { node, edge: edgeId }),
				{ select: [node] },
			);
		},
		onCancel: () => actions.cancelPreview(),
	});
}

/** Drags one end of a line somewhere else. */
export function reconnectGesture(
	controller: CanvasController,
	edge: ChartEdge,
	end: 'source' | 'target',
): Gesture {
	const { editor, viewport } = controller.stores;
	const other = end === 'source' ? edge.target : edge.source;
	return {
		name: 'line',
		cursor: 'crosshair',
		scrollsAtEdges: true,
		move(input) {
			const page = currentPage(editor.getState());
			const found = attachmentAt(page, input.chart, viewport.getState().viewport.zoom);
			const usable = canJoin(other, found.endpoint);
			const endpoint: Endpoint = usable ? found.endpoint : { type: 'point', ...input.chart };
			// Bends made for the old place rarely suit the new one.
			const waypoints = edge.routing === 'orthogonal' ? [] : edge.waypoints;
			editor.actions.preview((current) =>
				patchEdges(current, [edge.id], { [end]: endpoint, waypoints }),
			);
			controller.ui.setState({ connectTarget: usable ? found.target : null });
		},
		finish: () => editor.actions.commitPreview(),
		cancel: () => editor.actions.cancelPreview(),
	};
}

function roundTo(value: number, step: number): number {
	return Math.round(value / step) * step;
}

/** Drags a straight run of a line sideways, or pulls a new bend out of a straight or curved one. */
export function bendGesture(
	controller: CanvasController,
	start: PointerInput,
	edge: ChartEdge,
	route: EdgeRoute,
	segment: number,
): Gesture {
	const { editor } = controller.stores;
	const from = route.points[segment] as Point;
	const to = route.points[segment + 1] as Point;
	const isUpright = Math.abs(from.x - to.x) < Math.abs(from.y - to.y);
	return {
		name: 'bend',
		cursor: edge.routing === 'orthogonal' ? (isUpright ? 'ew-resize' : 'ns-resize') : 'move',
		scrollsAtEdges: true,
		move(input) {
			const step = input.ctrl || input.alt ? 1 : GridSize;
			let bent: ChartEdge;
			if (edge.routing === 'orthogonal') {
				const wanted = subtract(input.chart, start.chart);
				bent = moveSegment(edge, route, segment, {
					x: isUpright ? roundTo(from.x + wanted.x, step) - from.x : 0,
					y: isUpright ? 0 : roundTo(from.y + wanted.y, step) - from.y,
				});
			} else {
				const bend = { x: roundTo(input.chart.x, step), y: roundTo(input.chart.y, step) };
				bent = { ...edge, waypoints: edge.waypoints.toSpliced(segment, 0, bend) };
			}
			editor.actions.preview((page) => (page.edges[edge.id] ? putEdge(page, bent) : page));
		},
		finish: () => editor.actions.commitPreview(),
		cancel: () => editor.actions.cancelPreview(),
	};
}

/** Moves a bend that is already there. */
export function dragBendGesture(
	controller: CanvasController,
	edge: ChartEdge,
	waypoint: number,
): Gesture {
	const { editor } = controller.stores;
	return {
		name: 'bend',
		cursor: 'move',
		scrollsAtEdges: true,
		move(input) {
			const step = input.ctrl || input.alt ? 1 : GridSize;
			const bend = { x: roundTo(input.chart.x, step), y: roundTo(input.chart.y, step) };
			editor.actions.preview((page) =>
				patchEdges(page, [edge.id], { waypoints: edge.waypoints.with(waypoint, bend) }),
			);
		},
		finish: () => editor.actions.commitPreview(),
		cancel: () => editor.actions.cancelPreview(),
	};
}

/** Slides the text of a line along it. */
export function labelGesture(
	controller: CanvasController,
	edge: ChartEdge,
	route: EdgeRoute,
): Gesture {
	const { editor } = controller.stores;
	return {
		name: 'label',
		cursor: 'grabbing',
		move(input) {
			const { position } = closestPointOnRoute(route, input.chart);
			const labelPosition = Math.round(position * 1000) / 1000;
			editor.actions.preview((page) => patchEdges(page, [edge.id], { labelPosition }));
		},
		finish: () => editor.actions.commitPreview(),
		cancel: () => editor.actions.cancelPreview(),
	};
}
