import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import { SignInPromptStore, signedInAgain } from '../../api/signedOut.ts';
import { Dialog } from '../../components/Dialog.tsx';
import styles from './SignInForm.module.css';
import { SignInForm } from './SignInForm.tsx';

/** Appears over whatever is open while a chart has changes to save, so none of them are lost. */
export function SignInAgainDialog(): ReactElement | null {
	const needed = useStore(SignInPromptStore, (state) => state.needed);
	if (!needed) return null;
	return (
		<Dialog title="Sign in again" onClose={signedInAgain} ignoreOutsideClicks>
			<div className={styles.form}>
				<p>
					You have been signed out. Your latest changes are kept here and save once you sign in.
				</p>
				<SignInForm onSignedIn={signedInAgain} />
			</div>
		</Dialog>
	);
}
