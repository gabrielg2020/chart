import { nodeEndpoint, type Page } from '@chart/diagram';
import { describe, expect, it, vi } from 'vitest';
import { currentPage } from '../state/EditorContext.ts';
import { createEditorStore } from '../state/editorStore.ts';
import { createViewportStore } from '../state/viewport.ts';
import {
	type CommandContext,
	type CommandId,
	CommandIds,
	Commands,
	runCommand,
} from './commands.ts';
import { box, chartOf, container, line, pageOf } from './testPages.ts';

function setUp(selection: string[], readOnly = false): CommandContext {
	const page = pageOf(
		[
			box('a', 0, 0),
			box('b', 200, 40),
			box('c', 500, 90),
			box('locked', 0, 300, { locked: true }),
			container('box', 0, 600),
			box('inside', 40, 700, { parentId: 'box' }),
			box('beside', 240, 700, { parentId: 'box' }),
		],
		[line('ab', 'a', 'b'), line('within', 'inside', 'beside')],
	);
	const chart = chartOf(page);
	const editor = createEditorStore(
		chart,
		{ send: async () => 2, fetchChart: async () => chart },
		{ readOnly },
	);
	editor.actions.select(selection);
	const canvas = {
		fitToPage: vi.fn(),
		fitToSelection: vi.fn(),
		zoomTo: vi.fn(),
		zoomBy: vi.fn(),
		revealNode: vi.fn(),
		addShape: vi.fn(),
		copy: vi.fn(),
		cut: vi.fn(),
		paste: vi.fn(),
		editText: vi.fn(),
		stepHistory: vi.fn(),
	};
	return { editor, viewport: createViewportStore(), canvas };
}

function enabled(selection: string[], readOnly = false): Set<CommandId> {
	const context = setUp(selection, readOnly);
	return new Set(CommandIds.filter((id) => Commands[id].enabled(context)));
}

function shown({ editor }: CommandContext): Page {
	return currentPage(editor.getState());
}

describe('which commands are on offer', () => {
	it('needs enough shapes to line up or spread out', () => {
		expect(enabled(['a']).has('alignLeft')).toBe(false);
		expect(enabled(['a', 'b']).has('alignLeft')).toBe(true);
		expect(enabled(['a', 'b']).has('distributeHorizontally')).toBe(false);
		expect(enabled(['a', 'b', 'c']).has('distributeHorizontally')).toBe(true);
	});

	it('offers nothing that changes a locked shape except unlocking and copying it', () => {
		const offered = enabled(['locked']);
		expect(offered.has('delete')).toBe(false);
		expect(offered.has('editText')).toBe(false);
		expect(offered.has('lock')).toBe(true);
		expect(offered.has('copy')).toBe(true);
	});

	it('keeps line commands for lines and container commands for containers', () => {
		expect(enabled(['ab']).has('reverseLine')).toBe(true);
		expect(enabled(['a']).has('reverseLine')).toBe(false);
		expect(enabled(['a']).has('dissolveContainer')).toBe(false);
	});

	it('offers no way to change a chart that is read only', () => {
		const offered = enabled(['a', 'b', 'c'], true);
		for (const id of ['delete', 'paste', 'cut', 'group', 'alignLeft', 'lock', 'undo'] as const) {
			expect(offered.has(id), id).toBe(false);
		}
		expect(offered.has('zoomIn')).toBe(true);
	});
});

describe('running commands', () => {
	it('does nothing when the command is not on offer', () => {
		const context = setUp(['locked']);
		runCommand('delete', context);
		expect(shown(context).nodes.locked).toBeDefined();
	});

	it('locks a mixed selection first, and unlocks it once all of it is locked', () => {
		const context = setUp(['a', 'locked']);
		runCommand('lock', context);
		expect(shown(context).nodes.a?.locked).toBe(true);
		runCommand('lock', context);
		expect(shown(context).nodes.a?.locked).toBe(false);
		expect(shown(context).nodes.locked?.locked).toBe(false);
	});

	it('groups, ungroups and selects the copies it makes', () => {
		const context = setUp(['a', 'b']);
		runCommand('group', context);
		expect(shown(context).nodes.a?.groupId).not.toBeNull();
		runCommand('ungroup', context);
		expect(shown(context).nodes.a?.groupId).toBeNull();
		runCommand('duplicate', context);
		const { selection } = context.editor.getState();
		expect(selection.has('a')).toBe(false);
		expect(selection.size).toBeGreaterThanOrEqual(2);
	});
});

describe('what is selected after duplicating', () => {
	function kindsSelected(selection: string[]): [shapes: number, lines: number] {
		const context = setUp(selection);
		const before = shown(context);
		runCommand('duplicate', context);
		const { nodes, edges } = shown(context);
		const ids = [...context.editor.getState().selection];
		expect(ids.some((id) => id in before.nodes || id in before.edges)).toBe(false);
		return [ids.filter((id) => id in nodes).length, ids.filter((id) => id in edges).length];
	}

	it('is a container without what it holds, so that resizing leaves the contents alone', () => {
		expect(kindsSelected(['box'])).toEqual([1, 0]);
		expect(kindsSelected(['box', 'inside'])).toEqual([1, 0]);
	});

	it('is a line only when that was selected too', () => {
		expect(kindsSelected(['a', 'b'])).toEqual([2, 0]);
		expect(kindsSelected(['a', 'b', 'ab'])).toEqual([2, 1]);
	});
});

describe('connecting shapes', () => {
	it('joins them in the order they were selected, then selects the lines', () => {
		const context = setUp(['c', 'a', 'b']);
		runCommand('connect', context);
		const { edges } = shown(context);
		const { selection } = context.editor.getState();
		const ends = [...selection].map((id) => [edges[id]?.source, edges[id]?.target]);
		expect(ends).toEqual([
			[nodeEndpoint('c'), nodeEndpoint('a')],
			[nodeEndpoint('a'), nodeEndpoint('b')],
		]);
	});

	it('needs two shapes', () => {
		expect(enabled(['a', 'ab']).has('connect')).toBe(false);
		expect(enabled(['a', 'b']).has('connect')).toBe(true);
	});
});

it('offers to paste a style only onto what it fits', () => {
	runCommand('copyStyle', setUp(['a']));
	expect(enabled(['b']).has('pasteStyle')).toBe(true);
	expect(enabled(['ab']).has('pasteStyle')).toBe(false);
	expect(enabled(['locked']).has('pasteStyle')).toBe(false);
	runCommand('copyStyle', setUp(['ab']));
	expect(enabled(['within']).has('pasteStyle')).toBe(true);
	expect(enabled(['b']).has('pasteStyle')).toBe(false);
});

it('gives no two commands the same keys', () => {
	const keys = CommandIds.flatMap((id) => Commands[id].keys);
	expect(new Set(keys).size).toBe(keys.length);
});
