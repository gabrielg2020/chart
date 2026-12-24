import {
	closestPointOnRoute,
	type Id,
	nodeEndpoint,
	type Point,
	patchEdges,
	type Side,
	withGroups,
} from '@chart/diagram';
import { clampZoom, panBy, type Viewport, zoomAt } from '../state/viewport.ts';
import { waypointAt, withoutBendAt } from './bends.ts';
import type { CanvasController } from './CanvasController.ts';
import { RestingUi } from './canvasUi.ts';
import { attachmentAt } from './connect.ts';
import {
	bendGesture,
	dragBendGesture,
	drawLineGesture,
	labelGesture,
	reconnectGesture,
} from './gestures/lines.ts';
import { moveGesture } from './gestures/move.ts';
import { resizeGesture } from './gestures/resizeShapes.ts';
import { distanceBetween, type Gesture, type PointerInput } from './gestures/types.ts';
import { marqueeGesture, type Pinch, panGesture, pinchView } from './gestures/view.ts';
import {
	connectableAt,
	connectionSideAt,
	edgeEndAt,
	editableEdge,
	resizeBox,
	resizeHandleAt,
} from './handles.ts';
import { type Hit, hitTest } from './hitTest.ts';
import { HandleCursors } from './resize.ts';
import { isLocked } from './selection.ts';
import { DoubleClickInMs, LongPressInMs, Reach, reachAt, SmallestTouchTarget } from './settings.ts';
import { hasMod } from './shortcuts.ts';
import { edgeScroll, wheelZoomFactor } from './view.ts';

/** What a press will do, decided when it lands and carried out when it moves or lifts. */
interface Intent {
	/** Runs once the pointer has moved far enough to count as a drag. */
	drag?: (start: PointerInput) => Gesture | null;
	/** Runs when the pointer lifts without having moved. */
	click?: () => void;
	/** Starts dragging without waiting for the pointer to move. */
	immediate?: boolean;
}

interface Press extends Intent {
	pointerId: number;
	isTouch: boolean;
	start: PointerInput;
}

/** On a trackpad in Safari a pinch arrives as its own kind of event. */
interface SafariGestureEvent extends Event {
	scale: number;
	clientX: number;
	clientY: number;
}

const edgeScrollDelayInMs = 250;
const doubleClickReach = 6;
/** A middle click pastes on Linux, which is never what panning means. */
const middleClickPasteInMs = 150;

/** Marks an element inside the canvas that deals with its own clicks, such as the text box. */
export const OwnPointerAttribute = 'data-own-pointer';

export class PointerHandler {
	/** Where the mouse last was over the canvas, or null when it is elsewhere. */
	position: Point | null = null;
	#press: Press | null = null;
	#gesture: Gesture | null = null;
	#latest: PointerInput | null = null;
	#frame = 0;
	#spaceHeld = false;
	#fingers = new Map<number, Point>();
	#pinch: { from: Viewport; start: Pinch['fingers']; ids: [number, number] } | null = null;
	#longPress: ReturnType<typeof setTimeout> | undefined;
	#lastClick: { at: number; point: Point } | null = null;
	#enteredGroupAt = 0;
	#scrollingSince: number | null = null;
	#middleReleasedAt = 0;
	#isTouch = false;

	constructor(private readonly controller: CanvasController) {}

	attach(element: HTMLElement): () => void {
		const listeners = new AbortController();
		const { signal } = listeners;
		const listen = <Name extends keyof HTMLElementEventMap>(
			name: Name,
			handle: (event: HTMLElementEventMap[Name]) => void,
		): void => element.addEventListener(name, handle, { signal, passive: false });

		listen('pointerdown', (event) => this.#down(event, element));
		listen('pointermove', (event) => this.#moved(event));
		listen('pointerup', (event) => this.#up(event));
		listen('pointercancel', (event) => this.#lost(event));
		listen('pointerleave', (event) => {
			// A finger leaves each time it lifts, which must not hide what it has just selected.
			if (event.pointerType !== 'touch') this.#left();
		});
		listen('contextmenu', (event) => this.#contextMenu(event));
		listen('wheel', (event) => this.#wheel(event));
		listen('mousedown', (event) => {
			// Focus is moved by hand, and a middle press must not start the browser's own scrolling.
			if (!isOwnPointer(event)) event.preventDefault();
		});
		this.#listenForSafariPinch(element, signal);
		return () => {
			listeners.abort();
			this.cancel();
			cancelAnimationFrame(this.#frame);
		};
	}

	get isBusy(): boolean {
		return this.#gesture !== null;
	}

	get justReleasedMiddle(): boolean {
		return performance.now() - this.#middleReleasedAt < middleClickPasteInMs;
	}

	holdSpace(held: boolean): void {
		if (this.#spaceHeld === held) return;
		this.#spaceHeld = held;
		this.updateCursor();
	}

	/** Drops whatever the pointer is in the middle of. Returns whether there was anything. */
	cancel(): boolean {
		clearTimeout(this.#longPress);
		const wasBusy = this.#gesture !== null || this.#pinch !== null;
		this.#gesture?.cancel();
		this.#gesture = null;
		this.#press = null;
		this.#pinch = null;
		this.#scrollingSince = null;
		if (wasBusy) this.controller.ui.setState(RestingUi);
		return wasBusy;
	}

	/** Runs the drag again after a modifier key is pressed or let go. */
	modifiersChanged(event: KeyboardEvent): void {
		if (!this.#latest) return;
		this.#latest = { ...this.#latest, ...modifiersOf(event) };
		if (this.#gesture) this.#schedule();
	}

	selectionChanged(): void {
		if (this.#isTouch && !this.#press) this.#offerConnections();
	}

	/** Works out again what is under a pointer that has stayed still. */
	updateCursor(): void {
		if (this.#gesture || this.#press) return;
		if (this.position && this.#latest) this.#hover(this.#latest);
		else this.controller.ui.setState(RestingUi);
	}

	#input(event: PointerEvent | MouseEvent): PointerInput {
		const client = { x: event.clientX, y: event.clientY };
		return {
			screen: this.controller.toCanvas(client),
			chart: this.controller.toChart(client),
			...modifiersOf(event),
		};
	}

	#refreshed(input: PointerInput): PointerInput {
		const { viewport } = this.controller.stores.viewport.getState();
		return {
			...input,
			chart: {
				x: viewport.x + input.screen.x / viewport.zoom,
				y: viewport.y + input.screen.y / viewport.zoom,
			},
		};
	}

	#down(event: PointerEvent, element: HTMLElement): void {
		if (isOwnPointer(event)) return;
		this.#isTouch = event.pointerType === 'touch';
		const input = this.#input(event);
		this.#latest = input;
		if (this.#isTouch) {
			this.#fingers.set(event.pointerId, input.screen);
			if (this.#fingers.size === 2) this.#startPinch();
			if (this.#fingers.size > 1) return;
		}
		if (this.#press || event.button > 1) return;

		this.controller.finishText();
		this.controller.focus();
		element.setPointerCapture(event.pointerId);
		const intent = this.#intentFor(event, input);
		this.#press = {
			...intent,
			pointerId: event.pointerId,
			isTouch: this.#isTouch,
			start: input,
		};
		if (intent.immediate) this.#startDrag();
		if (this.#isTouch) {
			this.#longPress = setTimeout(() => this.#pressedLong(event), LongPressInMs);
		}
	}

	#pressedLong(event: PointerEvent): void {
		if (!this.#press || this.#gesture) return;
		this.#press = null;
		this.#openMenu({ x: event.clientX, y: event.clientY });
	}

	#moved(event: PointerEvent): void {
		if (this.#fingers.has(event.pointerId)) {
			this.#fingers.set(event.pointerId, this.#input(event).screen);
		}
		if (event.pointerType !== 'touch') this.position = { x: event.clientX, y: event.clientY };
		if (this.#press && this.#press.pointerId !== event.pointerId) return;
		if (!this.#pinch) this.#latest = this.#input(event);
		if (this.#press && !this.#gesture && this.#latest) {
			const { isTouch, start } = this.#press;
			const threshold = Reach.drag[isTouch ? 'touch' : 'mouse'];
			if (distanceBetween(start.screen, this.#latest.screen) >= threshold) this.#startDrag();
		}
		const isHovering = event.buttons === 0 && event.pointerType !== 'touch' && !isOwnPointer(event);
		if (this.#gesture || this.#pinch || (isHovering && !this.#press)) this.#schedule();
	}

	#startDrag(): void {
		clearTimeout(this.#longPress);
		const press = this.#press;
		if (!press) return;
		this.#gesture = press.drag?.(press.start) ?? null;
		if (!this.#gesture) {
			this.#press = null;
			return;
		}
		this.controller.ui.setState({
			...RestingUi,
			gesture: this.#gesture.name,
			cursor: this.#gesture.cursor ?? 'default',
		});
	}

	/** Pointers report far more often than the screen redraws, so work is done once a frame. */
	#schedule(): void {
		if (this.#frame) return;
		this.#frame = requestAnimationFrame(() => {
			this.#frame = 0;
			this.#update();
		});
	}

	#update(): void {
		if (this.#pinch) {
			this.#updatePinch();
			return;
		}
		if (!this.#latest) return;
		if (this.#gesture) {
			this.#scrollAtEdge(this.#gesture);
			this.#gesture.move(this.#refreshed(this.#latest));
		} else if (!this.#press && this.position) {
			this.#hover(this.#refreshed(this.#latest));
		}
	}

	#scrollAtEdge(gesture: Gesture): void {
		if (!gesture.scrollsAtEdges || !this.#latest) return;
		const { viewport, canvas } = this.controller.stores.viewport.getState();
		const speed = {
			x: edgeScroll(this.#latest.screen.x, canvas.width),
			y: edgeScroll(this.#latest.screen.y, canvas.height),
		};
		if (speed.x === 0 && speed.y === 0) {
			this.#scrollingSince = null;
			return;
		}
		this.#scrollingSince ??= performance.now();
		if (performance.now() - this.#scrollingSince > edgeScrollDelayInMs) {
			this.controller.setViewport(panBy(viewport, { x: -speed.x, y: -speed.y }));
		}
		this.#schedule();
	}

	#up(event: PointerEvent): void {
		clearTimeout(this.#longPress);
		if (event.button === 1) this.#middleReleasedAt = performance.now();
		if (this.#fingers.delete(event.pointerId) && this.#pinch) {
			this.#pinch = null;
			this.controller.ui.setState(RestingUi);
			return;
		}
		const press = this.#press;
		if (!press || press.pointerId !== event.pointerId) return;
		const input = this.#input(event);
		this.#latest = input;
		const gesture = this.#gesture;
		if (gesture) {
			gesture.move(input);
			gesture.finish(input);
		}
		this.#gesture = null;
		this.#press = null;
		this.#scrollingSince = null;
		if (gesture) {
			this.#lastClick = null;
			this.controller.ui.setState(RestingUi);
		} else {
			press.click?.();
			this.#countClick(input);
		}
		if (press.isTouch) this.#offerConnections();
		else this.#schedule();
	}

	#lost(event: PointerEvent): void {
		this.#fingers.delete(event.pointerId);
		this.cancel();
	}

	#left(): void {
		this.position = null;
		if (!this.#gesture && !this.#press) this.controller.ui.setState(RestingUi);
	}

	#countClick({ screen, chart }: PointerInput): void {
		const now = performance.now();
		const last = this.#lastClick;
		if (
			last &&
			now - last.at < DoubleClickInMs &&
			distanceBetween(last.point, screen) < doubleClickReach
		) {
			this.#lastClick = null;
			this.#doubleClick(chart, now);
			return;
		}
		this.#lastClick = { at: now, point: screen };
	}

	#doubleClick(point: Point, now: number): void {
		const { controller } = this;
		const state = controller.stores.editor.getState();
		if (state.readOnly || state.tool !== 'select') return;
		const hit = this.#hitAt(point);
		if (!hit || (hit.type === 'container' && hit.part === 'inside')) {
			controller.openPicker(point, { onPick: (shapeId) => controller.addShape(shapeId, point) });
			return;
		}
		// The second click already went into the group.
		if (now - this.#enteredGroupAt < DoubleClickInMs || isLocked(controller.page, hit.id)) return;
		const edge = controller.page.edges[hit.id];
		const route = controller.routes.get(hit.id);
		const straightened = edge && route && withoutBendAt(edge, route, point, this.#reach('handle'));
		if (straightened) {
			controller.stores.editor.actions.change((page) =>
				patchEdges(page, [edge.id], { waypoints: straightened.waypoints }),
			);
			return;
		}
		controller.stores.editor.actions.startTextEdit(hit.id);
	}

	#reach(kind: 'line' | 'handle' | 'connectionPoint'): number {
		return reachAt(kind, this.#isTouch, this.controller.zoom);
	}

	#hitAt(point: Point): Hit | null {
		const { page, routes, zoom } = this.controller;
		return hitTest(page, routes, point, {
			tolerance: this.#reach('line'),
			smallestTarget: this.#isTouch ? SmallestTouchTarget / zoom : 0,
		});
	}

	#intentFor(event: PointerEvent, input: PointerInput): Intent {
		const { controller } = this;
		const { editor } = controller.stores;
		const state = editor.getState();
		const pan = (start: PointerInput): Gesture => panGesture(controller, start);
		if (event.button === 1 || this.#spaceHeld || state.tool === 'pan') {
			return { drag: pan, immediate: true };
		}
		if (state.readOnly) {
			const hit = this.#hitAt(input.chart);
			return { drag: pan, click: () => editor.actions.select(hit ? [hit.id] : []) };
		}
		if (state.tool === 'line') {
			const { endpoint } = attachmentAt(controller.page, input.chart, controller.zoom);
			return { drag: (start) => drawLineGesture(controller, start, endpoint) };
		}
		return this.#handleIntent(input) ?? this.#hitIntent(this.#hitAt(input.chart), input);
	}

	/** Presses on something drawn around the selection, which sits above everything else. */
	#handleIntent({ chart }: PointerInput): Intent | null {
		const { controller } = this;
		const { routes, zoom } = controller;
		const state = controller.stores.editor.getState();
		const box = resizeBox(state);
		const handle = box && resizeHandleAt(box, chart, zoom, this.#reach('handle'));
		if (handle) return { drag: (start) => resizeGesture(controller, start, handle) };

		const side = this.#connectionSide(controller.ui.getState().connectable, chart);
		if (side) {
			const source = nodeEndpoint(side.nodeId, side.side);
			return { drag: (start) => drawLineGesture(controller, start, source) };
		}
		const edge = editableEdge(state);
		const route = edge && routes.get(edge.id);
		if (!edge || !route) return null;
		const end = edgeEndAt(route, chart, this.#reach('handle'));
		if (end) return { drag: () => reconnectGesture(controller, edge, end) };
		const bend =
			edge.routing === 'orthogonal' ? null : waypointAt(edge, chart, this.#reach('handle'));
		if (bend !== null) {
			return { drag: () => dragBendGesture(controller, edge, bend) };
		}
		return null;
	}

	#connectionSide(connectable: Id | null, point: Point): { nodeId: Id; side: Side } | null {
		const { page, zoom } = this.controller;
		const node = connectable === null ? undefined : page.nodes[connectable];
		if (!node) return null;
		const side = connectionSideAt(page, node, point, zoom, this.#reach('connectionPoint'));
		return side && { nodeId: node.id, side };
	}

	#hitIntent(hit: Hit | null, input: PointerInput): Intent {
		const { controller } = this;
		const { editor } = controller.stores;
		const { selection } = editor.getState();
		const adds = input.shift || input.ctrl;
		const sweep = (start: PointerInput): Gesture =>
			this.#isTouch ? panGesture(controller, start) : marqueeGesture(controller, start);
		if (!hit) return { drag: sweep, click: () => !adds && editor.actions.select([]) };
		if (hit.type === 'container' && hit.part === 'inside' && !selection.has(hit.id)) {
			return { drag: sweep, click: () => this.#select([hit.id], adds) };
		}

		const { page } = controller;
		const groupId = page.nodes[hit.id]?.groupId ?? null;
		const isInside = groupId !== null && controller.ui.getState().insideGroup === groupId;
		const ids = isInside ? new Set([hit.id]) : withGroups(page, [hit.id]);
		const wasSelected = [...ids].every((id) => selection.has(id));
		const select = (): void => {
			if (!wasSelected) this.#select(ids, adds);
		};
		// A finger might be about to pinch, so touching alone selects nothing. Dragging it moves the
		// view, except from something selected, or a chart could not be looked around without harm.
		if (!this.#isTouch) select();
		return {
			drag: (start) => {
				const isSwipe = this.#isTouch && !wasSelected;
				return (isSwipe ? null : this.#dragFor(hit, start)) ?? sweep(start);
			},
			click: () => {
				if (this.#isTouch) select();
				if (!wasSelected) return;
				if (adds) editor.actions.toggleSelected(ids);
				else if (selection.size > ids.size) editor.actions.select(ids);
				else if (groupId !== null && !isInside) this.#enterGroup(groupId, hit.id);
			},
		};
	}

	#select(ids: Iterable<Id>, adds: boolean): void {
		const { actions, getState } = this.controller.stores.editor;
		actions.select(adds ? [...getState().selection, ...ids] : ids);
	}

	#enterGroup(groupId: Id, nodeId: Id): void {
		this.#enteredGroupAt = performance.now();
		this.controller.ui.setState({ insideGroup: groupId });
		this.controller.stores.editor.actions.select([nodeId]);
	}

	/** Null when what was pressed cannot be dragged. */
	#dragFor(hit: Hit, start: PointerInput): Gesture | null {
		const { controller } = this;
		const { page, routes } = controller;
		const { selection } = controller.stores.editor.getState();
		const edge = page.edges[hit.id];
		const route = routes.get(hit.id);
		if (hit.type === 'edge' && edge && route && selection.size === 1) {
			if (edge.locked) return null;
			if (hit.part === 'text') return labelGesture(controller, edge, route);
			const isLoose = edge.source.type === 'point' && edge.target.type === 'point';
			if (!isLoose && !start.alt) return bendGesture(controller, start, edge, route, hit.segment);
		}
		return isLocked(page, hit.id) ? null : moveGesture(controller, start);
	}

	#hover(input: PointerInput): void {
		const { controller } = this;
		const { ui, page, zoom } = controller;
		const state = controller.stores.editor.getState();
		if (this.#spaceHeld || state.tool === 'pan') {
			ui.setState({ ...RestingUi, cursor: 'grab' });
			return;
		}
		const { chart } = input;
		if (state.tool === 'line') {
			const { target } = attachmentAt(page, chart, zoom);
			ui.setState({ ...RestingUi, cursor: 'crosshair', connectTarget: target });
			return;
		}
		const hit = this.#hitAt(chart);
		const isInside = hit?.type === 'container' && hit.part === 'inside';
		const hovered = hit && !isInside ? hit.id : null;
		if (state.readOnly) {
			ui.setState({ ...RestingUi, hovered, cursor: hovered === null ? 'grab' : 'pointer' });
			return;
		}
		const connectable = connectableAt({
			page,
			showing: ui.getState().connectable,
			hovered,
			point: chart,
			zoom,
			reach: this.#reach('connectionPoint'),
		});
		const box = resizeBox(state);
		const handle = box && resizeHandleAt(box, chart, zoom, this.#reach('handle'));
		if (handle) {
			ui.setState({ ...RestingUi, connectable, cursor: HandleCursors[handle] });
			return;
		}
		const side = this.#connectionSide(connectable, chart);
		if (side) {
			ui.setState({ ...RestingUi, connectable, hoveredSide: side.side, cursor: 'crosshair' });
			return;
		}
		ui.setState({ ...RestingUi, hovered, connectable, cursor: this.#cursorFor(hit, chart) });
	}

	#cursorFor(hit: Hit | null, point: Point): string {
		const { page, routes, stores } = this.controller;
		const state = stores.editor.getState();
		const edge = editableEdge(state);
		const route = edge && routes.get(edge.id);
		if (edge && route && edgeEndAt(route, point, this.#reach('handle'))) return 'grab';
		if (!hit) return 'default';
		if (isLocked(page, hit.id)) return 'default';
		if (hit.type !== 'edge') {
			const isInside = hit.type === 'container' && hit.part === 'inside';
			return state.selection.has(hit.id) || !isInside ? 'move' : 'default';
		}
		if (hit.part === 'text') return 'grab';
		const hitRoute = routes.get(hit.id);
		if (!hitRoute || page.edges[hit.id]?.routing !== 'orthogonal') return 'pointer';
		const { segment } = closestPointOnRoute(hitRoute, point);
		const from = hitRoute.points[segment];
		const to = hitRoute.points[segment + 1];
		if (!from || !to) return 'pointer';
		return Math.abs(from.x - to.x) < Math.abs(from.y - to.y) ? 'ew-resize' : 'ns-resize';
	}

	/** Without a mouse to hover with, the selected shape shows its connection points. */
	#offerConnections(): void {
		const { selection, readOnly } = this.controller.stores.editor.getState();
		const [id] = selection;
		const node = id === undefined ? undefined : this.controller.page.nodes[id];
		const offered = !readOnly && selection.size === 1 && node && !node.locked ? node.id : null;
		this.controller.ui.setState({ connectable: offered });
	}

	#startPinch(): void {
		const ids = [...this.#fingers.keys()] as [number, number];
		this.cancel();
		this.#pinch = {
			from: this.controller.stores.viewport.getState().viewport,
			start: [...this.#fingers.values()] as Pinch['fingers'],
			ids,
		};
		this.controller.ui.setState({ ...RestingUi, gesture: 'pinch' });
	}

	#updatePinch(): void {
		if (!this.#pinch) return;
		const now = this.#pinch.ids.map((id) => this.#fingers.get(id));
		if (!now[0] || !now[1]) return;
		const { from, start } = this.#pinch;
		this.controller.setViewport(pinchView(from, start, [now[0], now[1]], clampZoom));
	}

	#contextMenu(event: MouseEvent): void {
		if (isOwnPointer(event)) return;
		event.preventDefault();
		// A long press opens the menu itself, before some browsers send this as well.
		if (this.#isTouch || this.#gesture) return;
		const fromKeyboard = event.button !== 2 && event.detail === 0;
		if (fromKeyboard) {
			const bounds = this.controller.boundsOf(this.controller.stores.editor.getState().selection);
			const middle = bounds && {
				x: bounds.x + bounds.width / 2,
				y: bounds.y + bounds.height / 2,
			};
			const at = this.controller.toWindow(middle ?? this.controller.middleOfView());
			this.controller.ui.setState({ menu: { at, chartPoint: this.controller.toChart(at) } });
			return;
		}
		this.#openMenu({ x: event.clientX, y: event.clientY });
	}

	#openMenu(at: Point): void {
		const { controller } = this;
		controller.finishText();
		controller.focus();
		const chartPoint = controller.toChart(at);
		const hit = this.#hitAt(chartPoint);
		const { selection } = controller.stores.editor.getState();
		if (!hit) this.#select([], false);
		else if (!selection.has(hit.id)) this.#select(withGroups(controller.page, [hit.id]), false);
		controller.ui.setState({ menu: { at, chartPoint } });
	}

	#wheel(event: WheelEvent): void {
		event.preventDefault();
		const { viewport, canvas } = this.controller.stores.viewport.getState();
		const unit = { 0: 1, 1: 20, 2: canvas.height }[event.deltaMode] ?? 1;
		const delta = { x: event.deltaX * unit, y: event.deltaY * unit };
		const at = this.controller.toCanvas({ x: event.clientX, y: event.clientY });
		if (event.ctrlKey || event.metaKey) {
			this.controller.setViewport(zoomAt(viewport, at, viewport.zoom * wheelZoomFactor(delta.y)));
		} else {
			const sideways = event.shiftKey && delta.x === 0;
			this.controller.setViewport(
				panBy(viewport, sideways ? { x: -delta.y, y: 0 } : { x: -delta.x, y: -delta.y }),
			);
		}
		this.#schedule();
	}

	#listenForSafariPinch(element: HTMLElement, signal: AbortSignal): void {
		let from: Viewport | null = null;
		element.addEventListener(
			'gesturestart',
			(event) => {
				event.preventDefault();
				from = this.controller.stores.viewport.getState().viewport;
			},
			{ signal },
		);
		element.addEventListener(
			'gesturechange',
			(event) => {
				event.preventDefault();
				if (!from || this.#fingers.size > 0) return;
				const { scale, clientX, clientY } = event as SafariGestureEvent;
				const { viewport } = this.controller.stores.viewport.getState();
				const at = this.controller.toCanvas({ x: clientX, y: clientY });
				this.controller.setViewport(zoomAt(viewport, at, from.zoom * scale));
			},
			{ signal },
		);
	}
}

function modifiersOf(
	event: Pick<MouseEvent, 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey'>,
): Pick<PointerInput, 'shift' | 'alt' | 'ctrl'> {
	return { shift: event.shiftKey, alt: event.altKey, ctrl: hasMod(event) };
}

function isOwnPointer(event: Event): boolean {
	return (
		event.target instanceof Element && event.target.closest(`[${OwnPointerAttribute}]`) !== null
	);
}
