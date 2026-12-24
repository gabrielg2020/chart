import { isContainerShape } from '@chart/catalogue';
import {
	addEdge,
	alignNodes,
	automaticEnd,
	type ChartNode,
	copyElements,
	createEdge,
	dissolveContainers,
	distributeNodes,
	type EdgePatch,
	fitContainer,
	groupNodes,
	type Id,
	type NodePatch,
	nodeEndpoint,
	type Page,
	pasteElements,
	patchEdges,
	patchNodes,
	removeElements,
	reorderElements,
	setLocked,
	ungroupNodes,
} from '@chart/diagram';
import { openOverlay } from '../panels/panelStore.ts';
import { currentPage } from '../state/EditorContext.ts';
import type { EditorState, EditorStore, Tool } from '../state/editorStore.ts';
import type { ViewportStore } from '../state/viewport.ts';
import { copiedStyle, copyStyleOf, pasteStyleOnto } from './copiedStyle.ts';
import { isBold, isLocked, selectedEdges, selectedNodes, unlockedIds } from './selection.ts';
import { formatShortcut } from './shortcuts.ts';

/** What the canvas can do that is not a change to the chart. */
export interface CanvasActions {
	fitToPage(): void;
	fitToSelection(): void;
	/** 1 is 100%. Keeps the middle of the view where it is. */
	zoomTo(zoom: number): void;
	zoomBy(factor: number): void;
	/** Selects a shape or line on any page and brings it into view. */
	revealNode(id: Id): void;
	/** Adds a shape centred on a chart point, or in the middle of the view, and selects it. */
	addShape(shapeId: string, at?: { x: number; y: number }): void;
	copy(): void;
	cut(): void;
	paste(): void;
	editText(id: Id): void;
	/** Undoes or redoes, and follows when what changed would otherwise be out of sight. */
	stepHistory(direction: 'undo' | 'redo'): void;
}

export interface CommandContext {
	editor: EditorStore;
	viewport: ViewportStore;
	canvas: CanvasActions;
}

export const CommandIds = [
	'undo',
	'redo',
	'cut',
	'copy',
	'paste',
	'duplicate',
	'copyStyle',
	'pasteStyle',
	'delete',
	'selectAll',
	'editText',
	'bold',
	'italic',
	'openLink',
	'connect',
	'bringToFront',
	'bringForward',
	'sendBackward',
	'sendToBack',
	'group',
	'ungroup',
	'lock',
	'alignLeft',
	'alignCentre',
	'alignRight',
	'alignTop',
	'alignMiddle',
	'alignBottom',
	'distributeHorizontally',
	'distributeVertically',
	'fitContainer',
	'dissolveContainer',
	'reverseLine',
	'resetLine',
	'zoomIn',
	'zoomOut',
	'zoomToActualSize',
	'fitToPage',
	'fitToSelection',
	'selectTool',
	'panTool',
	'lineTool',
	'shortcuts',
] as const;
export type CommandId = (typeof CommandIds)[number];

export interface EditorCommand {
	id: CommandId;
	label: string;
	/** Ready to show, such as `Ctrl+Shift+G`. */
	shortcut?: string;
	/** Every key that runs it, written like `Mod+Shift+G`. */
	keys: string[];
	/** The browser turns its keys into clipboard events, which the canvas listens for instead. */
	handledByBrowser?: boolean;
	/** Set for a command that is on or off, such as bold. */
	checked?: (context: CommandContext) => boolean;
	enabled: (context: CommandContext) => boolean;
	run: (context: CommandContext) => void;
}

interface CommandDetails {
	label: string;
	keys?: string[];
	handledByBrowser?: boolean;
	checked?: (state: EditorState) => boolean;
	/** Leave out for a command that always works. */
	enabled?: (state: EditorState) => boolean;
	run: (context: CommandContext) => void;
}

const duplicateOffset = { x: 20, y: 20 };
const zoomStep = 1.25;

function canEdit(state: EditorState): boolean {
	return !state.readOnly;
}

function hasUnlocked(state: EditorState): boolean {
	return canEdit(state) && unlockedIds(currentPage(state), state.selection).length > 0;
}

function hasSelection(state: EditorState): boolean {
	return canEdit(state) && state.selection.size > 0;
}

function movableNodes(state: EditorState): ChartNode[] {
	return canEdit(state) ? selectedNodes(state).filter((node) => !node.locked) : [];
}

function soleId(state: EditorState): Id | null {
	const [id] = state.selection;
	return state.selection.size === 1 && id !== undefined ? id : null;
}

function linkOf(state: EditorState): string | null {
	const id = soleId(state);
	const page = currentPage(state);
	return id === null ? null : ((page.nodes[id] ?? page.edges[id])?.link ?? null);
}

function changeSelected(change: (page: Page, ids: ReadonlySet<Id>) => Page) {
	return ({ editor }: CommandContext): void => {
		const ids = editor.getState().selection;
		editor.actions.change((page) => change(page, ids));
	};
}

function patchStyle(style: NodePatch['style'] & EdgePatch['style']) {
	return changeSelected((page, ids) =>
		patchEdges(patchNodes(page, ids, { style }), ids, { style }),
	);
}

function reorder(label: string, key: string, to: 'front' | 'back' | 'forward' | 'backward') {
	return {
		label,
		keys: [key],
		enabled: hasUnlocked,
		run: changeSelected((page, ids) => reorderElements(page, ids, to)),
	};
}

function align(label: string, to: Parameters<typeof alignNodes>[2]): CommandDetails {
	return {
		label,
		enabled: (state) => movableNodes(state).length > 1,
		run: changeSelected((page, ids) => alignNodes(page, ids, to)),
	};
}

function distribute(label: string, axis: 'horizontal' | 'vertical'): CommandDetails {
	return {
		label,
		enabled: (state) => movableNodes(state).length > 2,
		run: changeSelected((page, ids) => distributeNodes(page, ids, axis)),
	};
}

function tool(label: string, key: string, name: Tool): CommandDetails {
	return {
		label,
		keys: [key],
		checked: (state) => state.tool === name,
		enabled: (state) => name !== 'line' || canEdit(state),
		run: ({ editor }) => editor.actions.setTool(name),
	};
}

function areAll(state: EditorState, test: (element: ChartNode) => boolean): boolean {
	const elements = [...selectedNodes(state), ...selectedEdges(state)];
	return elements.length > 0 && elements.every((element) => test(element as ChartNode));
}

const allBold = (state: EditorState): boolean => areAll(state, isBold);
const allItalic = (state: EditorState): boolean =>
	areAll(state, (element) => element.style.italic === true);
const allLocked = (state: EditorState): boolean => areAll(state, (element) => element.locked);

function selectedContainers(state: EditorState): ChartNode[] {
	return movableNodes(state).filter((node) => isContainerShape(node.shape));
}

const details: Record<CommandId, CommandDetails> = {
	undo: {
		label: 'Undo',
		keys: ['Mod+Z'],
		enabled: (state) => canEdit(state) && state.canUndo,
		run: ({ canvas }) => canvas.stepHistory('undo'),
	},
	redo: {
		label: 'Redo',
		keys: ['Mod+Shift+Z', 'Mod+Y'],
		enabled: (state) => canEdit(state) && state.canRedo,
		run: ({ canvas }) => canvas.stepHistory('redo'),
	},
	cut: {
		label: 'Cut',
		keys: ['Mod+X'],
		handledByBrowser: true,
		enabled: hasUnlocked,
		run: ({ canvas }) => canvas.cut(),
	},
	copy: {
		label: 'Copy',
		keys: ['Mod+C'],
		handledByBrowser: true,
		enabled: (state) => state.selection.size > 0,
		run: ({ canvas }) => canvas.copy(),
	},
	paste: {
		label: 'Paste',
		keys: ['Mod+V'],
		handledByBrowser: true,
		enabled: canEdit,
		run: ({ canvas }) => canvas.paste(),
	},
	duplicate: {
		label: 'Duplicate',
		keys: ['Mod+D'],
		enabled: hasSelection,
		run: ({ editor }) => {
			const page = currentPage(editor.getState());
			const copied = copyElements(page, editor.getState().selection);
			const pasted = pasteElements(page, copied, { offset: duplicateOffset });
			editor.actions.change(() => pasted.page, { select: pasted.outermost });
		},
	},
	copyStyle: {
		label: 'Copy style',
		keys: ['Mod+Alt+C'],
		enabled: hasSelection,
		run: ({ editor }) => {
			const state = editor.getState();
			copyStyleOf(selectedNodes(state), selectedEdges(state));
		},
	},
	pasteStyle: {
		label: 'Paste style',
		keys: ['Mod+Alt+V'],
		enabled: (state) => {
			const { node, edge } = copiedStyle.getState();
			return (
				(node !== null && movableNodes(state).length > 0) ||
				(edge !== null && canEdit(state) && selectedEdges(state).some((line) => !line.locked))
			);
		},
		run: changeSelected((page, ids) => pasteStyleOnto(page, ids, copiedStyle.getState())),
	},
	delete: {
		label: 'Delete',
		keys: ['Delete', 'Backspace'],
		enabled: hasUnlocked,
		run: changeSelected(removeElements),
	},
	selectAll: {
		label: 'Select all',
		keys: ['Mod+A'],
		run: ({ editor }) => {
			const page = currentPage(editor.getState());
			editor.actions.select(
				unlockedIds(page, [...Object.keys(page.nodes), ...Object.keys(page.edges)]),
			);
		},
	},
	editText: {
		label: 'Edit text',
		keys: ['Enter', 'F2'],
		enabled: (state) => {
			const id = soleId(state);
			return canEdit(state) && id !== null && !isLocked(currentPage(state), id);
		},
		run: ({ editor, canvas }) => {
			const id = soleId(editor.getState());
			if (id !== null) canvas.editText(id);
		},
	},
	bold: {
		label: 'Bold',
		keys: ['Mod+B'],
		checked: allBold,
		enabled: hasSelection,
		run: (context) => patchStyle({ bold: !allBold(context.editor.getState()) })(context),
	},
	italic: {
		label: 'Italic',
		keys: ['Mod+I'],
		checked: allItalic,
		enabled: hasSelection,
		run: (context) => patchStyle({ italic: !allItalic(context.editor.getState()) })(context),
	},
	openLink: {
		label: 'Open link',
		enabled: (state) => linkOf(state) !== null,
		run: ({ editor }) => {
			const link = linkOf(editor.getState());
			if (link !== null) window.open(link, '_blank', 'noopener,noreferrer');
		},
	},
	connect: {
		label: 'Connect',
		keys: ['Shift+L'],
		enabled: (state) => canEdit(state) && selectedNodes(state).length > 1,
		run: ({ editor }) => {
			const ids = selectedNodes(editor.getState()).map((node) => node.id);
			const lines = ids
				.slice(1)
				.map((id, index) =>
					createEdge({ source: nodeEndpoint(ids[index] as Id), target: nodeEndpoint(id) }),
				);
			editor.actions.change((page) => lines.reduce(addEdge, page), {
				select: lines.map((line) => line.id),
			});
		},
	},
	bringToFront: reorder('Bring to front', 'Mod+Shift+]', 'front'),
	bringForward: reorder('Bring forward', 'Mod+]', 'forward'),
	sendBackward: reorder('Send backward', 'Mod+[', 'backward'),
	sendToBack: reorder('Send to back', 'Mod+Shift+[', 'back'),
	group: {
		label: 'Group',
		keys: ['Mod+G'],
		enabled: (state) => canEdit(state) && selectedNodes(state).length > 1,
		run: changeSelected(groupNodes),
	},
	ungroup: {
		label: 'Ungroup',
		keys: ['Mod+Shift+G'],
		enabled: (state) =>
			canEdit(state) && selectedNodes(state).some((node) => node.groupId !== null),
		run: changeSelected(ungroupNodes),
	},
	lock: {
		label: 'Lock',
		keys: ['Mod+Shift+L'],
		checked: allLocked,
		enabled: hasSelection,
		run: ({ editor }) => {
			const state = editor.getState();
			editor.actions.change((page) => setLocked(page, state.selection, !allLocked(state)));
		},
	},
	alignLeft: align('Align left', 'left'),
	alignCentre: align('Align centre', 'centre'),
	alignRight: align('Align right', 'right'),
	alignTop: align('Align top', 'top'),
	alignMiddle: align('Align middle', 'middle'),
	alignBottom: align('Align bottom', 'bottom'),
	distributeHorizontally: distribute('Space out evenly across', 'horizontal'),
	distributeVertically: distribute('Space out evenly down', 'vertical'),
	fitContainer: {
		label: 'Fit to contents',
		enabled: (state) => {
			const { nodes } = currentPage(state);
			return selectedContainers(state).some((container) =>
				Object.values(nodes).some((node) => node.parentId === container.id),
			);
		},
		run: ({ editor }) => {
			const containers = selectedContainers(editor.getState());
			editor.actions.change((page) =>
				containers.reduce((current, container) => fitContainer(current, container.id), page),
			);
		},
	},
	dissolveContainer: {
		label: 'Remove container, keep contents',
		enabled: (state) => selectedContainers(state).length > 0,
		run: ({ editor }) => {
			const ids = selectedContainers(editor.getState()).map((container) => container.id);
			editor.actions.change((page) => dissolveContainers(page, ids));
		},
	},
	reverseLine: {
		label: 'Swap ends',
		enabled: (state) => canEdit(state) && selectedEdges(state).some((edge) => !edge.locked),
		run: changeSelected((page, ids) =>
			[...ids].reduce((current, id) => {
				const edge = current.edges[id];
				if (!edge) return current;
				return patchEdges(current, [id], {
					source: edge.target,
					target: edge.source,
					waypoints: edge.waypoints.toReversed(),
					labelPosition: edge.labelPosition === null ? null : 1 - edge.labelPosition,
				});
			}, page),
		),
	},
	resetLine: {
		label: 'Reset route',
		enabled: (state) =>
			canEdit(state) &&
			selectedEdges(state).some((edge) => !edge.locked && edge.waypoints.length > 0),
		run: changeSelected((page, ids) =>
			[...ids].reduce((current, id) => {
				const edge = current.edges[id];
				if (!edge) return current;
				// Bending a line fixes its sides, so they go back to automatic with the bends.
				return patchEdges(current, [id], {
					source: automaticEnd(edge.source),
					target: automaticEnd(edge.target),
					waypoints: [],
				});
			}, page),
		),
	},
	zoomIn: {
		label: 'Zoom in',
		keys: ['Mod+=', 'Mod+Shift+='],
		run: ({ canvas }) => canvas.zoomBy(zoomStep),
	},
	zoomOut: { label: 'Zoom out', keys: ['Mod+-'], run: ({ canvas }) => canvas.zoomBy(1 / zoomStep) },
	zoomToActualSize: {
		label: 'Zoom to 100%',
		keys: ['Mod+0'],
		run: ({ canvas }) => canvas.zoomTo(1),
	},
	fitToPage: {
		label: 'Fit page',
		keys: ['Shift+1'],
		run: ({ canvas }) => canvas.fitToPage(),
	},
	fitToSelection: {
		label: 'Fit selection',
		keys: ['Shift+2'],
		enabled: (state) => state.selection.size > 0,
		run: ({ canvas }) => canvas.fitToSelection(),
	},
	selectTool: tool('Select', 'V', 'select'),
	panTool: tool('Move around', 'H', 'pan'),
	lineTool: tool('Line', 'L', 'line'),
	shortcuts: {
		label: 'Keyboard shortcuts',
		keys: ['?'],
		run: () => openOverlay('shortcuts'),
	},
};

function buildCommand(id: CommandId): EditorCommand {
	const { label, keys = [], handledByBrowser, checked, enabled, run } = details[id];
	const [main] = keys;
	return {
		id,
		label,
		keys,
		enabled: ({ editor }) => enabled?.(editor.getState()) ?? true,
		run,
		...(main === undefined ? {} : { shortcut: formatShortcut(main) }),
		...(handledByBrowser ? { handledByBrowser } : {}),
		...(checked ? { checked: ({ editor }: CommandContext) => checked(editor.getState()) } : {}),
	};
}

/** Every command the keyboard, the context menu and the panels can run. */
export const Commands = Object.fromEntries(
	CommandIds.map((id) => [id, buildCommand(id)]),
) as Record<CommandId, EditorCommand>;

/** Runs a command if it makes sense right now. Returns whether it did. */
export function runCommand(id: CommandId, context: CommandContext): boolean {
	const command = Commands[id];
	if (!command.enabled(context)) return false;
	command.run(context);
	return true;
}
