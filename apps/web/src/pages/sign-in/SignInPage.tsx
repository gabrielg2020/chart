import { type ReactElement, useEffect } from 'react';
import { userMessageFor } from '../../api/client.ts';
import { useSession } from '../../api/queries.ts';
import { readReturnAddress } from '../../api/returnAddress.ts';
import { Button } from '../../components/Button.tsx';
import { CopyField } from '../../components/CopyField.tsx';
import { Logo } from '../../components/Logo.tsx';
import { usePageTitle } from '../usePageTitle.ts';
import { SignInForm } from './SignInForm.tsx';
import styles from './SignInPage.module.css';

/** A full page load, because some addresses to return to belong to the API rather than this app. */
function goBack(): void {
	window.location.replace(readReturnAddress(window.location));
}

export function SignInPage(): ReactElement {
	usePageTitle('Sign in');
	const session = useSession();
	const signedIn = session.data?.signedIn ?? false;

	useEffect(() => {
		if (signedIn) goBack();
	}, [signedIn]);

	return (
		<main className={styles.page}>
			<div className={styles.content}>
				<h1 className={styles.title}>
					<Logo size={28} />
					Chart
				</h1>
				{session.isError ? (
					<div className={styles.section}>
						<p role="alert">{userMessageFor(session.error)}</p>
						<Button onClick={() => void session.refetch()}>Try again</Button>
					</div>
				) : session.data && !session.data.passwordSet ? (
					<div className={styles.section}>
						<h2>Choose a password first</h2>
						<p>
							Nobody can sign in until there is a password. Run this in the Chart folder, on the
							machine that runs it.
						</p>
						<CopyField label="Command" hideLabel value="npm run set-password" />
						<p className={styles.note}>This page moves on by itself once it is set.</p>
					</div>
				) : (
					session.data && !signedIn && <SignInForm onSignedIn={goBack} />
				)}
			</div>
		</main>
	);
}
