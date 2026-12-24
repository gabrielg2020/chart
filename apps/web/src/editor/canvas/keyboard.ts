import { type Id, moveElements, type Point, placeInContainers, withGroups } from '@chart/diagram';
import { flushSync } from 'react-dom';
import { panBy } from '../state/viewport.ts';
import type { CanvasController } from './CanvasController.ts';
import { CommandIds, Commands, runCommand } from './commands.ts';
import { readingOrder } from './reading.ts';
import { isLocked } from './selection.ts';
import { hasMod, type KeyPress, matchesShortcut } from './shortcuts.ts';

const arrows: Record<string, Point> = {
	ArrowLeft: { x: -1, y: 0 },
	ArrowRight: { x: 1, y: 0 },
	ArrowUp: { x: 0, y: -1 },
	ArrowDown: { x: 0, y: 1 },
};
const modifierKeys = new Set(['Shift', 'Alt', 'Control', 'Meta']);
const scrollStep = 60;
const focusRing = 'data-focus-ring';

/** Set on anything that takes letters as text or commands of its own. */
const busyElsewhere =
	'input, textarea, select, [contenteditable]:not([contenteditable="false"]), dialog, [role="dialog"], [role="menu"], [role="listbox"]';

export function isTypingElsewhere(target: EventTarget | null): boolean {
	return target instanceof Element && target.closest(busyElsewhere) !== null;
}

/** A key that puts a character into text, including one that starts an accent. */
export function isTypingKey(event: KeyPress & { isAltGraph: boolean }): boolean {
	if (event.isAltGraph) return [...event.key].length === 1;
	if (event.ctrlKey || event.metaKey || event.altKey) return false;
	if (event.key === 'Dead' || event.key === 'Process') return true;
	return event.key !== ' ' && [...event.key].length === 1;
}

export function listenForKeys(controller: CanvasController): () => void {
	const listeners = new AbortController();
	const options = { signal: listeners.signal, capture: true };
	const { pointer } = controller;

	window.addEventListener('keydown', (event) => handleKeyDown(controller, event), options);
	window.addEventListener(
		'keyup',
		(event) => {
			if (event.key === ' ') pointer.holdSpace(false);
			if (!modifierKeys.has(event.key)) return;
			// Letting go of Alt would otherwise move to the browser's own menu.
			if (event.key === 'Alt' && pointer.isBusy) event.preventDefault();
			pointer.modifiersChanged(event);
		},
		options,
	);
	window.addEventListener('blur', () => pointer.holdSpace(false), options);
	return () => listeners.abort();
}

/** Browsers show a focus ring after any key press. Only someone tabbing about needs to see it. */
export function showFocusFromKeyboard(element: HTMLElement): () => void {
	const listeners = new AbortController();
	const options = { signal: listeners.signal, capture: true };
	let isTabbing = false;
	const hide = (): void => element.removeAttribute(focusRing);
	window.addEventListener('keydown', ({ key }) => (isTabbing = key === 'Tab'), options);
	window.addEventListener('keyup', () => (isTabbing = false), options);
	window.addEventListener('pointerdown', hide, options);
	element.addEventListener('blur', hide, options);
	element.addEventListener(
		'focus',
		({ target }) => element.toggleAttribute(focusRing, isTabbing && target === element),
		options,
	);
	return () => listeners.abort();
}

function handleKeyDown(controller: CanvasController, event: KeyboardEvent): void {
	const { pointer } = controller;
	if (event.defaultPrevented || event.isComposing || isTypingElsewhere(event.target)) return;
	// Focus falls back to the page when a button in a dialog is disabled, but the keys are still its.
	if (document.querySelector('dialog[open]')) return;
	if (modifierKeys.has(event.key)) {
		pointer.modifiersChanged(event);
		return;
	}
	if (event.key === 'Escape') {
		if (stepOut(controller)) event.preventDefault();
		return;
	}
	const onCanvas = controller.hasFocus();
	if (event.key === ' ') {
		if (!onCanvas) return;
		event.preventDefault();
		pointer.holdSpace(true);
		return;
	}
	if (pointer.isBusy) {
		event.preventDefault();
		return;
	}
	const press = pressOf(event);
	const typesOver = onCanvas && canTypeOver(controller) && startsText(press);
	const command = CommandIds.map((id) => Commands[id]).find(
		({ keys, handledByBrowser }) =>
			!handledByBrowser &&
			keys.some(
				(key) =>
					matchesShortcut(key, event) &&
					!(typesOver && isLetter(key)) &&
					// Windows reports AltGr as Ctrl and Alt together.
					!(press.isAltGraph && key.includes('Alt+')),
			),
	);
	if (command) {
		if (command.id === 'editText' && !onCanvas) return;
		event.preventDefault();
		event.stopPropagation();
		runCommand(command.id, controller.context);
		return;
	}
	if (typesOver) {
		startTyping(controller, event);
		return;
	}
	if (!onCanvas) return;
	if (event.key === 'Tab') tabThrough(controller, event);
	else if (arrows[event.key] && !event.altKey && !hasMod(event)) pressArrow(controller, event);
}

function pressOf(event: KeyboardEvent): KeyPress & { isAltGraph: boolean } {
	const { key, code, ctrlKey, metaKey, shiftKey, altKey } = event;
	const isAltGraph = event.getModifierState('AltGraph');
	return { key, code, ctrlKey, metaKey, shiftKey, altKey, isAltGraph };
}

/** Letters such as V pick a tool, unless something is selected and they are the start of its text. */
function isLetter(shortcut: string): boolean {
	return /^(Shift\+)?[A-Z]$/.test(shortcut);
}

/** Keys that open the shape search and the list of shortcuts, whatever is selected. */
const alwaysCommands = new Set(['/', '?']);

export function startsText(press: KeyPress & { isAltGraph: boolean }): boolean {
	return isTypingKey(press) && !alwaysCommands.has(press.key);
}

/** One shape or line, whose text typing replaces. */
function canTypeOver(controller: CanvasController): boolean {
	const { selection, readOnly } = controller.stores.editor.getState();
	const [id] = selection;
	return !readOnly && selection.size === 1 && id !== undefined && !isLocked(controller.page, id);
}

/** The text box takes focus while the key is still going down, so the letter itself lands in it. */
function startTyping(controller: CanvasController, event: KeyboardEvent): void {
	const [id] = controller.stores.editor.getState().selection;
	event.stopPropagation();
	flushSync(() => controller.stores.editor.actions.startTextEdit(id as Id, ''));
}

/** Escape backs out one step at a time. */
function stepOut(controller: CanvasController): boolean {
	const { pointer, ui, page } = controller;
	const { actions, getState } = controller.stores.editor;
	if (pointer.cancel()) return true;
	const { selection, tool } = getState();
	if (tool !== 'select') {
		actions.setTool('select');
		return true;
	}
	if (ui.getState().insideGroup !== null) {
		ui.setState({ insideGroup: null });
		actions.select(withGroups(page, selection));
		return true;
	}
	if (selection.size === 0) return false;
	actions.select([]);
	return true;
}

function tabThrough(controller: CanvasController, event: KeyboardEvent): void {
	const order = readingOrder(controller.page);
	const { selection } = controller.stores.editor.getState();
	const places = [...selection].map((id) => order.indexOf(id)).filter((index) => index >= 0);
	const forward = !event.shiftKey;
	const from = places.length === 0 ? (forward ? -1 : order.length) : Math.max(...places);
	const index = from + (forward ? 1 : -1);
	const id = order[index];
	// Past either end, Tab carries on to the panels as usual.
	if (id === undefined || event.target === document.body) return;
	event.preventDefault();
	const groupId = controller.page.nodes[id]?.groupId ?? null;
	(event.target as HTMLElement).removeAttribute(focusRing);
	controller.ui.setState({ insideGroup: groupId });
	controller.stores.editor.actions.select([id]);
	controller.scrollIntoView(id);
	controller.announceElement(id, { index, count: order.length });
}

function pressArrow(controller: CanvasController, event: KeyboardEvent): void {
	const direction = arrows[event.key] as Point;
	const { editor, viewport } = controller.stores;
	const { selection, readOnly } = editor.getState();
	event.preventDefault();
	if (selection.size === 0 || readOnly) {
		const step = event.shiftKey ? scrollStep * 4 : scrollStep;
		controller.setViewport(
			panBy(viewport.getState().viewport, { x: -direction.x * step, y: -direction.y * step }),
		);
		return;
	}
	const step = event.shiftKey ? 10 : 1;
	const delta = { x: direction.x * step, y: direction.y * step };
	editor.actions.change(
		(page) => placeInContainers(moveElements(page, selection, delta), selection),
		{ mergeKey: 'nudge' },
	);
}
