import type { ReactElement } from 'react';
import { Dialog } from '../../components/Dialog.tsx';
import { Commands } from '../canvas/index.ts';
import { type MouseOrKeys, ShortcutGroups } from './logic/shortcutGroups.ts';
import styles from './ShortcutsDialog.module.css';

export interface ShortcutsDialogProps {
	onClose: () => void;
}

export function ShortcutsDialog({ onClose }: ShortcutsDialogProps): ReactElement {
	return (
		<Dialog title="Keyboard shortcuts" size="medium" onClose={onClose}>
			<div className={styles.groups}>
				{ShortcutGroups.map(({ title, commands, extras = [] }) => (
					<section key={title}>
						<h3>{title}</h3>
						<dl>
							{commands.flatMap((id) => {
								const { label, shortcut } = Commands[id];
								return shortcut ? [<Shortcut key={id} label={label} keys={shortcut} />] : [];
							})}
							{extras.map((extra) => (
								<Shortcut key={extra.keys} {...extra} />
							))}
						</dl>
					</section>
				))}
			</div>
		</Dialog>
	);
}

function Shortcut({ label, keys }: MouseOrKeys): ReactElement {
	return (
		<div className={styles.shortcut}>
			<dt>{label}</dt>
			<dd>
				<kbd>{keys}</kbd>
			</dd>
		</div>
	);
}
