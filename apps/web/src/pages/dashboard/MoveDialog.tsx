import type { ChartSummary } from '@chart/contract';
import { type FormEvent, type ReactElement, useId, useState } from 'react';
import { userMessageFor } from '../../api/client.ts';
import { useUpdateChart } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { ChoiceGroup } from '../../components/ChoiceGroup.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { TextField } from '../../components/TextField.tsx';
import type { Folder } from './chartLists.ts';
import styles from './MoveDialog.module.css';

const noFolder = 'none';
const newFolder = 'new';

export function MoveDialog({
	chart,
	folders,
	onClose,
}: {
	chart: ChartSummary;
	folders: Folder[];
	onClose: () => void;
}): ReactElement {
	const formId = useId();
	const [choice, setChoice] = useState(
		folders.length === 0 ? newFolder : chart.folder === null ? noFolder : `in:${chart.folder}`,
	);
	const [name, setName] = useState('');
	const update = useUpdateChart();
	const isNew = choice === newFolder;
	const folder = isNew ? name.trim() : choice === noFolder ? null : choice.slice('in:'.length);

	const submit = (event: FormEvent): void => {
		event.preventDefault();
		if (folder === '') return;
		if (folder === chart.folder) onClose();
		else update.mutate({ id: chart.id, changes: { folder } }, { onSuccess: onClose });
	};

	return (
		<Dialog
			title="Move to folder"
			onClose={onClose}
			actions={
				<>
					<Button onClick={onClose}>Cancel</Button>
					<Button
						type="submit"
						form={formId}
						variant="primary"
						disabled={folder === '' || update.isPending}
					>
						Move
					</Button>
				</>
			}
		>
			<form id={formId} className={styles.form} onSubmit={submit}>
				{folders.length > 0 && (
					<ChoiceGroup
						label={`Folder for ${chart.title}`}
						hideLabel
						choices={[
							{ value: noFolder, label: 'No folder' },
							...folders.map((existing) => ({
								value: `in:${existing.name}`,
								label: existing.name,
							})),
							{ value: newFolder, label: 'New folder' },
						]}
						value={choice}
						onChange={setChoice}
					/>
				)}
				{isNew && (
					<TextField
						label="Name of the new folder"
						maxLength={100}
						autoComplete="off"
						autoFocus
						data-autofocus
						value={name}
						onChange={(event) => setName(event.target.value)}
					/>
				)}
				{update.isError && (
					<p role="alert" className={styles.problem}>
						{userMessageFor(update.error)}
					</p>
				)}
			</form>
		</Dialog>
	);
}
