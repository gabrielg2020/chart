import { isContainerShape } from '@chart/catalogue';
import type { ReactElement } from 'react';
import { Menu, type MenuItem } from '../../components/Menu.tsx';
import type { EditorState } from '../state/editorStore.ts';
import { useCanvasController, useCanvasUi } from './CanvasContext.ts';
import type { CanvasController } from './CanvasController.ts';
import { type CommandId, Commands, runCommand } from './commands.ts';
import { selectedEdges, selectedNodes } from './selection.ts';

type Entry = CommandId | 'divider';

const clipboard: Entry[] = [
	'cut',
	'copy',
	'paste',
	'duplicate',
	'divider',
	'copyStyle',
	'pasteStyle',
];
const order: Entry[] = ['bringToFront', 'bringForward', 'sendBackward', 'sendToBack'];

function entriesFor(state: EditorState): Entry[] {
	const nodes = selectedNodes(state);
	const edges = selectedEdges(state);
	if (nodes.length + edges.length === 0) {
		return state.readOnly
			? ['fitToPage', 'zoomToActualSize']
			: ['paste', 'selectAll', 'divider', 'fitToPage', 'zoomToActualSize'];
	}
	if (state.readOnly) return ['openLink', 'copy', 'divider', 'fitToSelection', 'fitToPage'];
	const text: Entry[] =
		nodes.length + edges.length === 1 ? ['editText', 'openLink', 'divider'] : [];
	const line: Entry[] =
		nodes.length === 0 && edges.length > 0 ? ['reverseLine', 'resetLine', 'divider'] : [];
	const container: Entry[] = nodes.some((node) => isContainerShape(node.shape))
		? ['fitContainer', 'dissolveContainer', 'divider']
		: [];
	const together: Entry[] = nodes.length > 1 ? ['connect', 'group', 'ungroup'] : [];
	return [
		...text,
		...clipboard,
		'divider',
		...line,
		...container,
		...order,
		'divider',
		...together,
		'lock',
		'divider',
		'delete',
	];
}

/** Commands that have nothing to do are left out rather than greyed, except the ones people look for. */
const alwaysShown = new Set<Entry>(['paste', 'editText']);

function menuItems(controller: CanvasController): MenuItem[] {
	const { context } = controller;
	const state = context.editor.getState();
	const items: MenuItem[] = [];
	for (const entry of entriesFor(state)) {
		if (entry === 'divider') {
			if (items.length > 0 && items.at(-1) !== 'divider') items.push('divider');
			continue;
		}
		const command = Commands[entry];
		const enabled = command.enabled(context);
		if (!enabled && !alwaysShown.has(entry)) continue;
		const isLocked = entry === 'lock' && command.checked?.(context) === true;
		items.push({
			label: isLocked ? 'Unlock' : command.label,
			disabled: !enabled,
			danger: entry === 'delete',
			onSelect: () => runCommand(entry, context),
			...(command.shortcut === undefined ? {} : { shortcut: command.shortcut }),
		});
	}
	if (items.at(-1) === 'divider') items.pop();
	return items;
}

export function ContextMenu(): ReactElement | null {
	const controller = useCanvasController();
	const menu = useCanvasUi((state) => state.menu);
	if (!menu) return null;
	return (
		<Menu
			key={`${menu.at.x} ${menu.at.y}`}
			at={menu.at}
			label="Actions"
			items={menuItems(controller)}
			onClose={() => controller.ui.setState({ menu: null })}
		/>
	);
}
