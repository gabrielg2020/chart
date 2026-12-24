import { getShape, isContainerShape } from '@chart/catalogue';
import {
	addNode,
	createNode,
	type Id,
	type Page,
	type Point,
	pageBounds,
	type Rect,
	type RouteMap,
	removeElements,
} from '@chart/diagram';
import { currentPage, type EditorStores } from '../state/EditorContext.ts';
import {
	clampZoom,
	fitRect,
	panBy,
	toChartPoint,
	toScreenPoint,
	type Viewport,
	zoomAt,
} from '../state/viewport.ts';
import { type CanvasUiStore, createCanvasUi } from './canvasUi.ts';
import { copyFromMenu, listenForClipboard, pasteFromMenu } from './clipboardEvents.ts';
import type { CanvasActions, CommandContext } from './commands.ts';
import { listenForShapeDrops } from './dropShape.ts';
import { freeSpot } from './freeSpot.ts';
import { adoptContents } from './gestures/resizeShapes.ts';
import { listenForKeys, showFocusFromKeyboard } from './keyboard.ts';
import { PointerHandler } from './PointerHandler.ts';
import { describeElement } from './reading.ts';
import { RouteCache } from './sceneCache.ts';
import { GridSize } from './settings.ts';
import { elementRect, isSeen, lostFromSight, type Sight } from './sight.ts';
import { withText } from './textFit.ts';
import {
	between,
	boundsOf,
	broughtIntoView,
	centredOn,
	drawnAreaFor,
	fitMargin,
	onWholePixels,
	scrollToShow,
	visibleRect,
} from './view.ts';

export const TextShapeId = 'general.text';

const glideInMs = 160;
const closestFit = 1.5;
/** What is drawn around a selection, beyond the shapes themselves. */
const roomForHandles = 16;

export interface PickerOptions {
	/** Shape that the new one will be joined to. */
	from?: string | undefined;
	onPick: (shapeId: string) => void;
	onCancel?: () => void;
}

function holdsAny(page: Page, ids: ReadonlySet<Id>): boolean {
	return [...ids].some((id) => id in page.nodes || id in page.edges);
}

/** Everything the canvas does that needs its element: the view, focus, and input of every kind. */
export class CanvasController implements CanvasActions {
	readonly ui: CanvasUiStore = createCanvasUi();
	readonly context: CommandContext;
	readonly pointer: PointerHandler;
	readonly #routes = new RouteCache();
	readonly #viewports = new Map<Id, Viewport>();
	#element: HTMLElement | null = null;
	/** Where the canvas starts in the window. */
	#corner: Point = { x: 0, y: 0 };
	#glide = 0;

	constructor(readonly stores: EditorStores) {
		this.context = { ...stores, canvas: this };
		this.pointer = new PointerHandler(this);
	}

	get page(): Page {
		return currentPage(this.stores.editor.getState());
	}

	get routes(): RouteMap {
		return this.#routes.for(this.page);
	}

	routesFor(page: Page): RouteMap {
		return this.#routes.for(page);
	}

	get zoom(): number {
		return this.stores.viewport.getState().viewport.zoom;
	}

	/** Starts listening on the canvas element. Returns how to stop. */
	attach(element: HTMLElement): () => void {
		this.#element = element;
		const { editor, viewport } = this.stores;
		const resizes = new ResizeObserver(() => this.#measure());
		resizes.observe(element);
		this.#measure();
		const stops = [
			() => resizes.disconnect(),
			viewport.subscribe(() => this.#updateDrawnArea()),
			editor.subscribe((state, before) => {
				if (state.pageId !== before.pageId) this.#showPage(before.pageId, state.pageId);
				if (state.selection !== before.selection) {
					this.#leaveGroupIfElsewhere();
					this.pointer.selectionChanged();
				}
				if (state.tool !== before.tool) this.pointer.updateCursor();
			}),
			this.pointer.attach(element),
			listenForKeys(this),
			showFocusFromKeyboard(element),
			listenForClipboard(this),
			listenForShapeDrops(this, element),
		];
		return () => {
			for (const stop of stops) stop();
			cancelAnimationFrame(this.#glide);
			this.#element = null;
		};
	}

	// The view

	setViewport(viewport: Viewport): void {
		cancelAnimationFrame(this.#glide);
		this.#putViewport(viewport);
	}

	#putViewport(viewport: Viewport): void {
		this.stores.viewport.setState({
			viewport: onWholePixels(viewport, window.devicePixelRatio || 1),
		});
	}

	/** Moves there smoothly, for a jump that would otherwise be hard to follow. */
	glideTo(target: Viewport): void {
		cancelAnimationFrame(this.#glide);
		const { viewport: from, canvas } = this.stores.viewport.getState();
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			this.#putViewport(target);
			return;
		}
		const startedAt = performance.now();
		const step = (now: number): void => {
			const progress = Math.min(1, Math.max(0, (now - startedAt) / glideInMs));
			this.#putViewport(progress === 1 ? target : between(from, target, canvas, progress));
			if (progress < 1) this.#glide = requestAnimationFrame(step);
		};
		this.#glide = requestAnimationFrame(step);
	}

	#measure(): void {
		if (!this.#element) return;
		const { left, top, width, height } = this.#element.getBoundingClientRect();
		const { viewport, canvas: before } = this.stores.viewport.getState();
		if (width === 0 || height === 0 || (before.width === width && before.height === height)) return;
		this.stores.viewport.setState({ canvas: { width, height } });
		if (before.width === 0) {
			this.#putViewport(this.#fittedToPage());
		} else {
			// The chart stays where it was on screen when a panel beside it opens or closes.
			this.setViewport(panBy(viewport, { x: this.#corner.x - left, y: this.#corner.y - top }));
		}
		this.#corner = { x: left, y: top };
	}

	#updateDrawnArea(): void {
		const { viewport, canvas } = this.stores.viewport.getState();
		const { drawnArea } = this.ui.getState();
		const next = drawnAreaFor(visibleRect(viewport, canvas), drawnArea);
		if (next !== drawnArea) this.ui.setState({ drawnArea: next });
	}

	#showPage(before: Id, now: Id): void {
		this.#viewports.set(before, this.stores.viewport.getState().viewport);
		this.pointer.cancel();
		this.ui.setState({ insideGroup: null, drawnArea: null });
		this.setViewport(this.#viewports.get(now) ?? this.#fittedToPage());
	}

	#fittedToPage(): Viewport {
		const { canvas } = this.stores.viewport.getState();
		const bounds = pageBounds(this.page, this.routes);
		return bounds ? fitRect(bounds, canvas, fitMargin(canvas)) : { x: 0, y: 0, zoom: 1 };
	}

	fitToPage(): void {
		this.glideTo(this.#fittedToPage());
	}

	fitToSelection(): void {
		const bounds = this.boundsOf(this.stores.editor.getState().selection);
		if (bounds) this.#glideToFit(bounds, closestFit);
	}

	/** Brings several things into view at once, starting with a page where some are out of view. */
	showElements(ids: ReadonlySet<Id>): void {
		if (!this.#areOnScreen(ids, this.page)) {
			this.#fitElements(ids);
			return;
		}
		const elsewhere = this.stores.editor
			.getState()
			.document.pages.find((page) => page.id !== this.page.id && holdsAny(page, ids));
		if (!elsewhere) return;
		this.stores.editor.actions.setPage(elsewhere.id);
		this.#fitElements(ids);
	}

	#fitElements(ids: ReadonlySet<Id>): void {
		const bounds = this.boundsOf(ids);
		if (bounds) this.#glideToFit(bounds, 1);
	}

	#glideToFit(bounds: Rect, maxZoom: number): void {
		const { canvas } = this.stores.viewport.getState();
		this.glideTo(fitRect(bounds, canvas, fitMargin(canvas) + roomForHandles, maxZoom));
	}

	zoomTo(zoom: number): void {
		const { viewport, canvas } = this.stores.viewport.getState();
		const middle = { x: canvas.width / 2, y: canvas.height / 2 };
		this.glideTo(zoomAt(viewport, middle, clampZoom(zoom)));
	}

	zoomBy(factor: number): void {
		this.zoomTo(this.zoom * factor);
	}

	revealNode(id: Id): void {
		const { document } = this.stores.editor.getState();
		const page = document.pages.find(({ nodes, edges }) => id in nodes || id in edges);
		if (!page) return;
		if (page.id !== this.page.id) this.stores.editor.actions.setPage(page.id);
		this.stores.editor.actions.select([id]);
		const bounds = this.boundsOf([id]);
		const { viewport, canvas } = this.stores.viewport.getState();
		if (!bounds) return;
		const readable = Math.max(viewport.zoom, 0.6);
		if (readable !== viewport.zoom || scrollToShow(viewport, canvas, bounds)) {
			this.glideTo(centredOn(bounds, canvas, readable));
		}
	}

	/** Scrolls as little as possible to bring something on screen. */
	scrollIntoView(id: Id): void {
		const bounds = this.boundsOf([id]);
		const { viewport, canvas } = this.stores.viewport.getState();
		const target = bounds && scrollToShow(viewport, canvas, bounds);
		if (target) this.glideTo(target);
	}

	boundsOf(ids: Iterable<Id>): Rect | null {
		const { page, routes } = this;
		return boundsOf(Array.from(ids, (id) => elementRect({ page, routes }, id)));
	}

	#sight(): Sight {
		const { viewport, canvas } = this.stores.viewport.getState();
		return { page: this.page, routes: this.routes, visible: visibleRect(viewport, canvas) };
	}

	stepHistory(direction: 'undo' | 'redo'): void {
		const { actions, getState } = this.stores.editor;
		const { document } = getState();
		const before = this.#sight();
		actions[direction]();
		const after = this.#sight();
		const was = document.pages.find(({ id }) => id === after.page.id);
		if (!was) return;
		const isSamePage = was.id === before.page.id;
		const bounds = this.boundsOf(lostFromSight(was, isSamePage ? before : null, after));
		if (!bounds) return;
		const { viewport, canvas } = this.stores.viewport.getState();
		this.glideTo(broughtIntoView(viewport, canvas, bounds));
	}

	/** Whether all of them can be seen, leaving out any that are gone. */
	isInView(ids: ReadonlySet<Id>): boolean {
		const { pages } = this.stores.editor.getState().document;
		return pages.every((page) =>
			page.id === this.page.id ? this.#areOnScreen(ids, page) : !holdsAny(page, ids),
		);
	}

	#areOnScreen(ids: ReadonlySet<Id>, page: Page): boolean {
		const sight = this.#sight();
		return [...ids]
			.filter((id) => id in page.nodes || id in page.edges)
			.every((id) => isSeen(sight, id));
	}

	/** From window coordinates to the page. */
	toChart(client: Point): Point {
		return toChartPoint(this.stores.viewport.getState().viewport, this.toCanvas(client));
	}

	/** From window coordinates to pixels from the top left of the canvas. */
	toCanvas(client: Point): Point {
		const box = this.#element?.getBoundingClientRect();
		return { x: client.x - (box?.left ?? 0), y: client.y - (box?.top ?? 0) };
	}

	toWindow(chart: Point): Point {
		const box = this.#element?.getBoundingClientRect();
		const point = toScreenPoint(this.stores.viewport.getState().viewport, chart);
		return { x: point.x + (box?.left ?? 0), y: point.y + (box?.top ?? 0) };
	}

	middleOfView(): Point {
		const { viewport, canvas } = this.stores.viewport.getState();
		return toChartPoint(viewport, { x: canvas.width / 2, y: canvas.height / 2 });
	}

	// Shapes and text

	addShape(shapeId: string, at?: Point): void {
		if (this.stores.editor.getState().readOnly) return;
		const shape = createNode({ shape: shapeId });
		const centre = at ?? this.middleOfView();
		const snap = (value: number): number => Math.round(value / GridSize) * GridSize;
		const placed = {
			...shape,
			x: snap(centre.x - shape.width / 2),
			y: snap(centre.y - shape.height / 2),
		};
		const node = at ? placed : { ...placed, ...freeSpot(this.page, placed) };
		this.stores.editor.actions.change((page) => this.withShape(page, node), { select: [node.id] });
		if (!at) this.scrollIntoView(node.id);
		this.readyToType(node.id);
	}

	/** Adds a shape, and lets a new container take in the shapes it covers. */
	withShape(page: Page, node: Page['nodes'][Id]): Page {
		const added = addNode(page, node);
		return isContainerShape(node.shape) ? adoptContents(added, node.id) : added;
	}

	/** Typing with a shape selected replaces its text. Plain text opens straight away. */
	readyToType(id: Id): void {
		this.focus();
		if (this.page.nodes[id]?.shape === TextShapeId) this.editText(id);
	}

	editText(id: Id): void {
		// A menu gives focus back as it closes, which would take it straight out of the text box.
		setTimeout(() => this.stores.editor.actions.startTextEdit(id));
	}

	/** Keeps what has been typed. A piece of text left empty has nothing to show, so it goes. */
	finishText(): void {
		const { editor } = this.stores;
		const { editingText } = editor.getState();
		if (!editingText) return;
		const { id } = editingText;
		const node = this.page.nodes[id];
		const text = (node ?? this.page.edges[id])?.text ?? '';
		if (node?.shape === TextShapeId && text.trim() === '') {
			editor.actions.change((page) => removeElements(page, [id]));
		} else {
			// Blank lines at the end cannot be seen, but push the rest out of place.
			const kept = text.trimEnd();
			if (kept !== text) editor.actions.preview((page) => withText(page, id, kept));
			editor.actions.commitPreview();
		}
		editor.actions.endTextEdit();
	}

	openPicker(at: Point, { from, onPick, onCancel }: PickerOptions): void {
		const close = (): boolean => {
			if (!this.ui.getState().picker) return false;
			this.ui.setState({ picker: null });
			this.focus();
			return true;
		};
		this.ui.setState({
			picker: {
				at: this.toWindow(at),
				from,
				onPick: (shapeId) => {
					if (close()) onPick(shapeId);
				},
				onClose: () => {
					if (close()) onCancel?.();
				},
			},
		});
	}

	copy(): void {
		void copyFromMenu(this, false);
	}

	cut(): void {
		void copyFromMenu(this, true);
	}

	paste(): void {
		void pasteFromMenu(this);
	}

	// Focus and speech

	focus(): void {
		this.#element?.focus({ preventScroll: true });
	}

	hasFocus(): boolean {
		return document.activeElement === this.#element || document.activeElement === document.body;
	}

	announce(announcement: string): void {
		this.ui.setState({ announcement });
	}

	announceElement(id: Id, position?: { index: number; count: number }): void {
		const node = this.page.nodes[id];
		if (!node) return;
		const place = position ? `, ${position.index + 1} of ${position.count}` : '';
		this.announce(`${describeElement(node, getShape(node.shape).name)}${place}`);
	}

	#leaveGroupIfElsewhere(): void {
		const { insideGroup } = this.ui.getState();
		if (insideGroup === null) return;
		const { selection } = this.stores.editor.getState();
		const { nodes } = this.page;
		if (![...selection].some((id) => nodes[id]?.groupId === insideGroup)) {
			this.ui.setState({ insideGroup: null });
		}
	}
}
