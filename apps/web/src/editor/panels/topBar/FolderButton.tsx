import { Folder, FolderPlus } from 'lucide-react';
import { type FormEvent, type ReactElement, useState } from 'react';
import { useCharts } from '../../../api/queries.ts';
import { Button } from '../../../components/Button.tsx';
import { Dialog } from '../../../components/Dialog.tsx';
import { Menu, type MenuItem } from '../../../components/Menu.tsx';
import { TextField } from '../../../components/TextField.tsx';
import { useEditor } from '../../state/EditorContext.ts';
import { closeOverlay, openOverlay } from '../panelStore.ts';
import { useChangeDetails } from './TitleBox.tsx';
import styles from './topBar.module.css';

/** Which folder the chart is in, and where to move it. */
export function FolderButton(): ReactElement {
	const folder = useEditor((state) => state.folder);
	const [at, setAt] = useState<{ x: number; y: number } | null>(null);
	return (
		<>
			<Button
				variant="quiet"
				icon={Folder}
				className={styles.folder}
				title={folder ? `In ${folder}` : 'Put in a folder'}
				aria-label={folder ? `Folder: ${folder}` : 'Put in a folder'}
				aria-haspopup="menu"
				aria-expanded={at !== null}
				onClick={({ currentTarget }) => {
					const { left, bottom } = currentTarget.getBoundingClientRect();
					setAt({ x: left, y: bottom + 4 });
				}}
			>
				{folder && <span>{folder}</span>}
			</Button>
			{at && <FolderMenu at={at} onClose={() => setAt(null)} />}
		</>
	);
}

function useFolders(): string[] {
	const charts = useCharts().data ?? [];
	const current = useEditor((state) => state.folder);
	const names = new Set([current, ...charts.map((chart) => chart.folder)]);
	return [...names].filter((name) => name !== null).sort((a, b) => a.localeCompare(b, 'en-GB'));
}

function FolderMenu({
	at,
	onClose,
}: {
	at: { x: number; y: number };
	onClose: () => void;
}): ReactElement {
	const current = useEditor((state) => state.folder);
	const change = useChangeDetails();
	const folders = useFolders();
	const items: MenuItem[] = [
		{ label: 'No folder', checked: current === null, onSelect: () => change({ folder: null }) },
		...folders.map((folder) => ({
			label: folder,
			checked: folder === current,
			onSelect: () => change({ folder }),
		})),
		'divider',
		{ label: 'New folder', icon: FolderPlus, onSelect: () => openOverlay('newFolder') },
	];
	return <Menu at={at} items={items} label="Folder" onClose={onClose} />;
}

/** Names a folder that does not exist yet, or on a phone also offers those that do. */
export function FolderDialog({ isNew = false }: { isNew?: boolean }): ReactElement {
	const current = useEditor((state) => state.folder);
	const folders = useFolders();
	const change = useChangeDetails();
	const [name, setName] = useState('');
	const submit = (event: FormEvent): void => {
		event.preventDefault();
		if (name.trim() === '') return;
		change({ folder: name.trim() });
		closeOverlay();
	};
	return (
		<Dialog title={isNew ? 'New folder' : 'Move to a folder'} onClose={closeOverlay}>
			<form className={styles.folderForm} onSubmit={submit}>
				<TextField
					label={isNew ? 'Name' : 'Folder'}
					hint={folderHint(isNew, current)}
					maxLength={100}
					autoComplete="off"
					data-autofocus
					{...(isNew ? {} : { list: 'chart-folders' })}
					value={name}
					onChange={(event) => setName(event.target.value)}
				/>
				<datalist id="chart-folders">
					{folders.map((folder) => (
						<option key={folder} value={folder} />
					))}
				</datalist>
				<Button type="submit" variant="primary" disabled={name.trim() === ''}>
					{isNew ? 'Create' : 'Move'}
				</Button>
			</form>
		</Dialog>
	);
}

function folderHint(isNew: boolean, current: string | null): string | undefined {
	if (isNew) return 'This chart moves into it.';
	return current ? `Now in ${current}` : undefined;
}
