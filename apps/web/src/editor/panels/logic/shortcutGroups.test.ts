import { expect, it } from 'vitest';
import { CommandIds, Commands } from '../../canvas/index.ts';
import { ShortcutGroups } from './shortcutGroups.ts';

it('lists every command that has a shortcut', () => {
	const listed = new Set(ShortcutGroups.flatMap((group) => group.commands));
	const missing = CommandIds.filter((id) => Commands[id].shortcut && !listed.has(id));
	// The list itself opens with this one.
	expect(missing).toEqual(['shortcuts']);
});
