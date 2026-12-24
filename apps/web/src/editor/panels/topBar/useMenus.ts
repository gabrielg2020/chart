import {
	AlignCenterHorizontal,
	AlignCenterVertical,
	AlignEndHorizontal,
	AlignEndVertical,
	AlignHorizontalSpaceAround,
	AlignStartHorizontal,
	AlignStartVertical,
	AlignVerticalSpaceAround,
	BringToFront,
	Group,
	Lock,
	LockOpen,
	type LucideIcon,
	Monitor,
	Moon,
	SendToBack,
	Sun,
	Ungroup,
} from 'lucide-react';
import type { MenuItem } from '../../../components/Menu.tsx';
import { type ThemePreference, ThemePreferences, useTheme } from '../../../theme/theme.ts';
import { type BoundCommand, useCommand } from '../../canvas/index.ts';

export function commandItem(command: BoundCommand, icon?: LucideIcon, label?: string): MenuItem {
	return {
		label: label ?? command.label,
		disabled: !command.enabled,
		onSelect: command.run,
		...(icon ? { icon } : {}),
		...(command.shortcut ? { shortcut: command.shortcut } : {}),
	};
}

/** Everything that arranges what is selected. */
export function useArrangeItems(): MenuItem[] {
	const lock = useCommand('lock');
	return [
		commandItem(useCommand('alignLeft'), AlignStartVertical),
		commandItem(useCommand('alignCentre'), AlignCenterVertical),
		commandItem(useCommand('alignRight'), AlignEndVertical),
		commandItem(useCommand('alignTop'), AlignStartHorizontal),
		commandItem(useCommand('alignMiddle'), AlignCenterHorizontal),
		commandItem(useCommand('alignBottom'), AlignEndHorizontal),
		commandItem(useCommand('distributeHorizontally'), AlignHorizontalSpaceAround),
		commandItem(useCommand('distributeVertically'), AlignVerticalSpaceAround),
		'divider',
		commandItem(useCommand('bringToFront'), BringToFront),
		commandItem(useCommand('bringForward')),
		commandItem(useCommand('sendBackward')),
		commandItem(useCommand('sendToBack'), SendToBack),
		'divider',
		commandItem(useCommand('group'), Group),
		commandItem(useCommand('ungroup'), Ungroup),
		commandItem(lock, lock.checked ? LockOpen : Lock, lock.checked ? 'Unlock' : 'Lock'),
	];
}

const themes: Record<ThemePreference, { label: string; icon: LucideIcon }> = {
	system: { label: 'Match the system', icon: Monitor },
	light: { label: 'Light', icon: Sun },
	dark: { label: 'Dark', icon: Moon },
};

export function useThemeMenu(): { icon: LucideIcon; items: MenuItem[] } {
	const { preference, theme, setPreference } = useTheme();
	return {
		icon: themes[theme].icon,
		items: ThemePreferences.map((option) => ({
			label: themes[option].label,
			icon: themes[option].icon,
			checked: option === preference,
			onSelect: () => setPreference(option),
		})),
	};
}
