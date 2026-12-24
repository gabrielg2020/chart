import { MinimumPasswordLength, NewPasswordSchema } from '@chart/contract';
import { type FormEvent, type ReactElement, useState } from 'react';
import { ApiError, userMessageFor } from '../../api/client.ts';
import { useChangePassword } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { formatWait } from '../../components/formatTime.ts';
import { TextField } from '../../components/TextField.tsx';
import { showToast } from '../../components/toasts.ts';
import styles from './PasswordForm.module.css';

type Problems = Partial<Record<'current' | 'next' | 'repeated', string>>;

const emptyFields = { current: '', next: '', repeated: '' };

function findProblems({ current, next, repeated }: typeof emptyFields): Problems {
	const problems: Problems = {};
	const checked = NewPasswordSchema.safeParse(next);
	if (!current) problems.current = 'Enter your current password';
	if (!checked.success) problems.next = checked.error.issues[0]?.message ?? 'Choose another';
	else if (repeated !== next) problems.repeated = 'This is not the same as the new password';
	return problems;
}

function explain(error: Error): string {
	if (error instanceof ApiError && error.retryAfterInSeconds !== null) {
		return `Too many attempts. Try again in ${formatWait(error.retryAfterInSeconds)}.`;
	}
	return userMessageFor(error);
}

export function PasswordForm(): ReactElement {
	const [fields, setFields] = useState(emptyFields);
	const [disconnectAgents, setDisconnectAgents] = useState(false);
	const [problems, setProblems] = useState<Problems>({});
	const change = useChangePassword();

	const submit = (event: FormEvent): void => {
		event.preventDefault();
		const found = findProblems(fields);
		setProblems(found);
		if (Object.keys(found).length > 0) return;
		change.mutate(
			{ currentPassword: fields.current, newPassword: fields.next, disconnectAgents },
			{
				onSuccess: () => {
					setFields(emptyFields);
					setDisconnectAgents(false);
					showToast(
						disconnectAgents
							? 'Password changed. Every other device is signed out, and agents and apps are disconnected.'
							: 'Password changed. Every other device is signed out. Agents and apps are still connected.',
					);
				},
				onError: (error) => setProblems({ current: explain(error) }),
			},
		);
	};

	const field = (
		name: keyof typeof emptyFields,
	): {
		value: string;
		error: string | null;
		onChange: (event: { target: { value: string } }) => void;
	} => ({
		value: fields[name],
		error: problems[name] ?? null,
		onChange: ({ target }) => {
			setFields((current) => ({ ...current, [name]: target.value }));
			setProblems((current) => ({ ...current, [name]: undefined }));
		},
	});

	return (
		<form className={styles.form} onSubmit={submit} noValidate>
			{/* Password managers file a password under a name, so give them one. */}
			<input type="text" name="username" autoComplete="username" value="owner" readOnly hidden />
			<TextField
				label="Current password"
				type="password"
				autoComplete="current-password"
				{...field('current')}
			/>
			<TextField
				label="New password"
				type="password"
				autoComplete="new-password"
				hint={`At least ${MinimumPasswordLength} characters`}
				{...field('next')}
			/>
			<TextField
				label="New password again"
				type="password"
				autoComplete="new-password"
				{...field('repeated')}
			/>
			<label className={styles.check}>
				<input
					type="checkbox"
					checked={disconnectAgents}
					onChange={({ target }) => setDisconnectAgents(target.checked)}
				/>
				Also disconnect agents and apps
			</label>
			<div>
				<Button type="submit" disabled={change.isPending}>
					Change password
				</Button>
			</div>
		</form>
	);
}
