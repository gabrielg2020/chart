import type { ChartDocument, Id } from '@chart/diagram';
import { ArrowLeft, ArrowRight, Copy, Pencil, Trash2 } from 'lucide-react';
import type { MenuItem } from '../../../components/Menu.tsx';
import { canAddPage } from '../logic/pageChanges.ts';
import type { PageActions } from './usePageActions.ts';

export function pageMenuItems(
	document: ChartDocument,
	id: Id,
	actions: PageActions,
	onRename: () => void,
): MenuItem[] {
	const index = document.pages.findIndex((page) => page.id === id);
	const last = document.pages.length - 1;
	return [
		{ label: 'Rename', icon: Pencil, onSelect: onRename },
		{
			label: 'Duplicate',
			icon: Copy,
			disabled: !canAddPage(document),
			onSelect: () => actions.duplicate(id),
		},
		'divider',
		{
			label: 'Move left',
			icon: ArrowLeft,
			disabled: index === 0,
			onSelect: () => actions.move(id, index - 1),
		},
		{
			label: 'Move right',
			icon: ArrowRight,
			disabled: index === last,
			onSelect: () => actions.move(id, index + 1),
		},
		'divider',
		{
			label: 'Delete page',
			icon: Trash2,
			danger: true,
			disabled: last === 0,
			onSelect: () => actions.remove(id),
		},
	];
}
