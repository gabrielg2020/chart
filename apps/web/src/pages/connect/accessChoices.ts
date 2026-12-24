import type { AccessScope } from '@chart/contract';
import type { Choice } from '../../components/ChoiceGroup.tsx';

export const AccessChoices: Choice<AccessScope>[] = [
	{ value: 'read', label: 'Read only', hint: 'Look at your charts and export them' },
	{
		value: 'write',
		label: 'Read and write',
		hint: 'Also create charts, change or rename any chart you have, go back to earlier versions, and move charts to the bin. A version is saved before it changes your work. It cannot delete a chart for good or share one.',
	},
];

export function describeAccess(scope: AccessScope): string {
	return scope === 'write' ? 'Read and write' : 'Read only';
}
