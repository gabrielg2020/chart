import type { ChartSummary } from '@chart/contract';
import { type FormEvent, type ReactElement, useEffect, useId, useRef, useState } from 'react';
import { userMessageFor } from '../../api/client.ts';
import { useUpdateChart } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { TextField } from '../../components/TextField.tsx';

export function RenameDialog({
	chart,
	onClose,
}: {
	chart: ChartSummary;
	onClose: () => void;
}): ReactElement {
	const formId = useId();
	const field = useRef<HTMLInputElement>(null);
	const [title, setTitle] = useState(chart.title);
	const update = useUpdateChart();

	useEffect(() => field.current?.select(), []);

	const submit = (event: FormEvent): void => {
		event.preventDefault();
		const next = title.trim();
		if (!next) return;
		if (next === chart.title) onClose();
		else update.mutate({ id: chart.id, changes: { title: next } }, { onSuccess: onClose });
	};

	return (
		<Dialog
			title="Rename chart"
			onClose={onClose}
			actions={
				<>
					<Button onClick={onClose}>Cancel</Button>
					<Button
						type="submit"
						form={formId}
						variant="primary"
						disabled={!title.trim() || update.isPending}
					>
						Rename
					</Button>
				</>
			}
		>
			<form id={formId} onSubmit={submit}>
				<TextField
					ref={field}
					label="Name"
					maxLength={200}
					autoComplete="off"
					value={title}
					error={update.isError ? userMessageFor(update.error) : null}
					onChange={(event) => setTitle(event.target.value)}
				/>
			</form>
		</Dialog>
	);
}
