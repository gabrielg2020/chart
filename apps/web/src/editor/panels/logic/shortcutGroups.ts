import { type CommandId, formatShortcut } from '../../canvas/index.ts';

/** For what the shared command list does not hold, such as things done with the mouse. */
export interface MouseOrKeys {
	label: string;
	keys: string;
}

export const ShortcutGroups: { title: string; commands: CommandId[]; extras?: MouseOrKeys[] }[] = [
	{
		title: 'Tools',
		commands: ['selectTool', 'panTool', 'lineTool'],
		extras: [
			{ label: 'Move around with any tool', keys: 'Space and drag' },
			{ label: 'Search shapes', keys: '/' },
			{ label: 'Find in this chart', keys: formatShortcut('Mod+F') },
		],
	},
	{
		title: 'Edit',
		commands: [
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
		],
	},
	{
		title: 'Text',
		commands: ['editText', 'bold', 'italic'],
		extras: [{ label: 'Replace the text', keys: 'Start typing' }],
	},
	{
		title: 'Arrange',
		commands: [
			'connect',
			'group',
			'ungroup',
			'lock',
			'bringToFront',
			'bringForward',
			'sendBackward',
			'sendToBack',
		],
		extras: [
			{ label: 'Nudge', keys: 'Arrows' },
			{ label: 'Nudge further', keys: 'Shift+Arrows' },
		],
	},
	{
		title: 'View',
		commands: ['zoomIn', 'zoomOut', 'zoomToActualSize', 'fitToPage', 'fitToSelection'],
		extras: [{ label: 'Next shape', keys: 'Tab' }],
	},
];
