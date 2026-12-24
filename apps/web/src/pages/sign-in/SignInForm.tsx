import { type FormEvent, type ReactElement, useRef, useState } from 'react';
import { ApiError, userMessageFor } from '../../api/client.ts';
import { useSignIn } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { formatWait } from '../../components/formatTime.ts';
import { TextField } from '../../components/TextField.tsx';
import styles from './SignInForm.module.css';
import { useSecondsUntil } from './useSecondsUntil.ts';

export function SignInForm({ onSignedIn }: { onSignedIn: () => void }): ReactElement {
	const field = useRef<HTMLInputElement>(null);
	const [password, setPassword] = useState('');
	const [problem, setProblem] = useState<string | null>(null);
	const [waitUntil, setWaitUntil] = useState<number | null>(null);
	const secondsToWait = useSecondsUntil(waitUntil);
	const signIn = useSignIn();

	const submit = (event: FormEvent): void => {
		event.preventDefault();
		if (!password) {
			setProblem('Enter your password');
			field.current?.focus();
			return;
		}
		setProblem(null);
		setWaitUntil(null);
		signIn.mutate(
			{ password },
			{
				onSuccess: onSignedIn,
				onError: (error) => {
					if (error instanceof ApiError && error.retryAfterInSeconds !== null) {
						setWaitUntil(Date.now() + error.retryAfterInSeconds * 1_000);
					} else setProblem(userMessageFor(error));
					field.current?.select();
				},
			},
		);
	};

	return (
		<form className={styles.form} onSubmit={submit} noValidate>
			{/* Password managers file a password under a name, so give them one. */}
			<input type="text" name="username" autoComplete="username" value="owner" readOnly hidden />
			<TextField
				ref={field}
				label="Password"
				type="password"
				name="password"
				autoComplete="current-password"
				autoFocus
				data-autofocus
				value={password}
				error={
					secondsToWait > 0
						? `Too many attempts. Try again in ${formatWait(secondsToWait)}.`
						: problem
				}
				onChange={(event) => {
					setPassword(event.target.value);
					setProblem(null);
				}}
			/>
			<Button type="submit" variant="primary" disabled={signIn.isPending || secondsToWait > 0}>
				{signIn.isPending ? 'Signing in' : 'Sign in'}
			</Button>
		</form>
	);
}
