import type { AccessScope } from '@chart/contract';
import { type FormEvent, type ReactElement, useId, useState } from 'react';
import { userMessageFor } from '../../api/client.ts';
import { useCreateToken } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { ChoiceGroup } from '../../components/ChoiceGroup.tsx';
import { CopyField } from '../../components/CopyField.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { TextField } from '../../components/TextField.tsx';
import { AccessChoices } from '../connect/accessChoices.ts';
import { claudeCodeCommand } from './agentCommands.ts';
import styles from './NewTokenDialog.module.css';

export function NewTokenDialog({ onClose }: { onClose: () => void }): ReactElement {
	const formId = useId();
	const [name, setName] = useState('');
	const [scope, setScope] = useState<AccessScope>('write');
	const create = useCreateToken();

	const submit = (event: FormEvent): void => {
		event.preventDefault();
		if (name.trim()) create.mutate({ name: name.trim(), scope });
	};

	if (create.data) {
		const { secret, token } = create.data;
		return (
			<Dialog
				key="ready"
				title={`${token.name} is ready`}
				size="medium"
				onClose={onClose}
				ignoreOutsideClicks
				actions={
					<Button variant="primary" onClick={onClose}>
						Done
					</Button>
				}
			>
				<div className={styles.form}>
					<p>
						Copy what you need now. The token is not kept anywhere, so it cannot be shown again.
					</p>
					<CopyField
						label="Command for Claude Code"
						focusFirst
						value={claudeCodeCommand(window.location.origin, secret)}
						hint="Run it once in a terminal, and Claude Code can use Chart in every project."
					/>
					<CopyField label="Token" value={secret} hint="For any other tool that speaks MCP." />
				</div>
			</Dialog>
		);
	}

	return (
		<Dialog
			title="New token"
			onClose={onClose}
			actions={
				<>
					<Button onClick={onClose}>Cancel</Button>
					<Button
						type="submit"
						form={formId}
						variant="primary"
						disabled={!name.trim() || create.isPending}
					>
						Create token
					</Button>
				</>
			}
		>
			<form id={formId} className={styles.form} onSubmit={submit}>
				<TextField
					label="Name"
					maxLength={100}
					autoComplete="off"
					placeholder="Claude Code on my laptop"
					hint="Shown next to every change made with it."
					data-autofocus
					value={name}
					error={create.isError ? userMessageFor(create.error) : null}
					onChange={(event) => setName(event.target.value)}
				/>
				<ChoiceGroup
					label="What it can do"
					choices={AccessChoices}
					value={scope}
					onChange={setScope}
				/>
			</form>
		</Dialog>
	);
}
