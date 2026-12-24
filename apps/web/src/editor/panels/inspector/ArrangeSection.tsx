import {
	AlignCenterHorizontal,
	AlignCenterVertical,
	AlignEndHorizontal,
	AlignEndVertical,
	AlignHorizontalSpaceAround,
	AlignStartHorizontal,
	AlignStartVertical,
	AlignVerticalSpaceAround,
	type LucideIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { IconButton } from '../../../components/Button.tsx';
import { type CommandId, useCommand } from '../../canvas/index.ts';
import { Section } from '../controls/Section.tsx';
import styles from './inspector.module.css';

const buttons: { command: CommandId; icon: LucideIcon }[] = [
	{ command: 'alignLeft', icon: AlignStartVertical },
	{ command: 'alignCentre', icon: AlignCenterVertical },
	{ command: 'alignRight', icon: AlignEndVertical },
	{ command: 'distributeHorizontally', icon: AlignHorizontalSpaceAround },
	{ command: 'alignTop', icon: AlignStartHorizontal },
	{ command: 'alignMiddle', icon: AlignCenterHorizontal },
	{ command: 'alignBottom', icon: AlignEndHorizontal },
	{ command: 'distributeVertically', icon: AlignVerticalSpaceAround },
];

/** Lining up several shapes. */
export function ArrangeSection(): ReactElement {
	return (
		<Section title="Line up">
			<div className={styles.arrange}>
				{buttons.map(({ command, icon }) => (
					<ArrangeButton key={command} command={command} icon={icon} />
				))}
			</div>
		</Section>
	);
}

function ArrangeButton({ command, icon }: { command: CommandId; icon: LucideIcon }): ReactElement {
	const { label, enabled, run } = useCommand(command);
	return <IconButton icon={icon} label={label} disabled={!enabled} onClick={run} />;
}
