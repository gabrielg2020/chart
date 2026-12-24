import {
	type Clipboard,
	copyElements,
	type Point,
	pasteElements,
	removeElements,
	unionRects,
} from '@chart/diagram';
import { showToast } from '../../components/toasts.ts';
import type { CanvasController } from './CanvasController.ts';
import {
	type ClipboardContent,
	readClipboard,
	textShape,
	writeClipboard,
} from './clipboardFormat.ts';
import { isTypingElsewhere } from './keyboard.ts';
import { GridSize } from './settings.ts';

const stepBetweenPastes = 20;

/** Kept for when the browser will not let a menu item read the clipboard. */
let lastCopied: ClipboardContent | null = null;

function isOurs(event: ClipboardEvent): boolean {
	const selected = window.getSelection();
	return !isTypingElsewhere(event.target) && (selected === null || selected.isCollapsed);
}

/** Copies the selection, and with `cut` removes it. Null when there is nothing to copy. */
function takeSelection(controller: CanvasController, cut: boolean): ClipboardContent | null {
	const { actions, getState } = controller.stores.editor;
	const { selection, readOnly } = getState();
	const copied = copyElements(controller.page, selection);
	if (copied.nodes.length + copied.edges.length === 0) return null;
	const content = writeClipboard(copied);
	lastCopied = content;
	pastes.set(controller, null);
	if (cut && !readOnly) actions.change((page) => removeElements(page, selection));
	return content;
}

interface LastPaste {
	content: string;
	at: Point;
	count: number;
}

/** Where each editor last pasted, so that pasting again steps along instead of stacking up. */
const pastes = new WeakMap<CanvasController, LastPaste | null>();

function nextPlace(controller: CanvasController, content: string): Point {
	const { position } = controller.pointer;
	const wanted = position ? controller.toChart(position) : controller.middleOfView();
	const last = pastes.get(controller);
	const isRepeat =
		last?.content === content && Math.hypot(last.at.x - wanted.x, last.at.y - wanted.y) < 1;
	const count = isRepeat ? last.count + 1 : 0;
	pastes.set(controller, { content, at: wanted, count });
	const step = count * stepBetweenPastes;
	return { x: wanted.x + step, y: wanted.y + step };
}

/** Moves by whole steps of the grid, so that what was in line with it stays in line. */
function offsetTo(clipboard: Clipboard, centre: Point): Point | null {
	const bounds = unionRects(clipboard.nodes);
	if (!bounds) return null;
	const snap = (value: number): number => Math.round(value / GridSize) * GridSize;
	return {
		x: snap(centre.x - bounds.x - bounds.width / 2),
		y: snap(centre.y - bounds.y - bounds.height / 2),
	};
}

export function pasteContent(controller: CanvasController, content: ClipboardContent): void {
	const { actions, getState } = controller.stores.editor;
	if (getState().readOnly) return;
	const text = readClipboard(content) ? null : textShape(content.text);
	const clipboard = readClipboard(content) ?? (text && { nodes: [text], edges: [] });
	if (!clipboard) return;
	const centre = nextPlace(controller, content.html + content.text);
	const offset = offsetTo(clipboard, centre);
	const pasted = pasteElements(controller.page, clipboard, offset ? { offset } : { centre });
	if (pasted.ids.length === 0) {
		showToast('This page has no room for that many shapes.', { tone: 'problem' });
		return;
	}
	actions.change(() => pasted.page, { select: pasted.outermost });
	controller.focus();
}

export function listenForClipboard(controller: CanvasController): () => void {
	const listeners = new AbortController();
	const { signal } = listeners;
	const take = (event: ClipboardEvent, cut: boolean): void => {
		if (!isOurs(event) || !event.clipboardData) return;
		const content = takeSelection(controller, cut);
		if (!content) return;
		event.preventDefault();
		event.clipboardData.setData('text/html', content.html);
		event.clipboardData.setData('text/plain', content.text);
	};
	document.addEventListener('copy', (event) => take(event, false), { signal });
	document.addEventListener('cut', (event) => take(event, true), { signal });
	document.addEventListener(
		'paste',
		(event) => {
			if (!isOurs(event) || !event.clipboardData) return;
			event.preventDefault();
			if (controller.pointer.justReleasedMiddle) return;
			pasteContent(controller, {
				html: event.clipboardData.getData('text/html'),
				text: event.clipboardData.getData('text/plain'),
			});
		},
		{ signal },
	);
	return () => listeners.abort();
}

export async function copyFromMenu(controller: CanvasController, cut: boolean): Promise<void> {
	const content = takeSelection(controller, cut);
	if (!content) return;
	const asBlob = (type: string, data: string): Blob => new Blob([data], { type });
	try {
		await navigator.clipboard.write([
			new ClipboardItem({
				'text/html': asBlob('text/html', content.html),
				'text/plain': asBlob('text/plain', content.text),
			}),
		]);
	} catch {
		showToast('Copied for use in this tab only. Your browser blocked the clipboard.');
	}
}

export async function pasteFromMenu(controller: CanvasController): Promise<void> {
	const content = await readSystemClipboard();
	if (content) pasteContent(controller, content);
	else showToast('Your browser blocked the clipboard. Use the keyboard to paste.');
}

async function readSystemClipboard(): Promise<ClipboardContent | null> {
	try {
		const [item] = await navigator.clipboard.read();
		const read = async (type: string): Promise<string> =>
			item?.types.includes(type) ? (await item.getType(type)).text() : '';
		return { html: await read('text/html'), text: await read('text/plain') };
	} catch {
		return lastCopied;
	}
}
