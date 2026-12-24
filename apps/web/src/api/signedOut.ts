import { createStore } from 'zustand/vanilla';
import { signInAddress } from './returnAddress.ts';

/** `needed` is true while an open chart is waiting for its owner to sign in again. */
export const SignInPromptStore = createStore<{ needed: boolean }>(() => ({ needed: false }));

let pagesToKeep = 0;

/** Several calls can be refused at once, and each new navigation would cancel the one before. */
const leavingTakesInMs = 2_000;
let leftAt = Number.NEGATIVE_INFINITY;

/**
 * While a chart is open, being signed out asks for the password on top of it. Leaving the page would
 * throw away changes that have not been saved yet.
 */
export function keepPageWhenSignedOut(): () => void {
	pagesToKeep += 1;
	return () => {
		pagesToKeep -= 1;
		if (pagesToKeep === 0) SignInPromptStore.setState({ needed: false });
	};
}

export function handleSignedOut(): void {
	if (pagesToKeep > 0) {
		SignInPromptStore.setState({ needed: true });
		return;
	}
	if (performance.now() - leftAt < leavingTakesInMs) return;
	leftAt = performance.now();
	window.location.assign(signInAddress(window.location));
}

export function signedInAgain(): void {
	SignInPromptStore.setState({ needed: false });
}
