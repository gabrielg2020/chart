import { useEffect, useRef, useState } from 'react';

export interface Draft {
	/** What the box shows: what is being typed, or the stored value. */
	text: string;
	isTyping: boolean;
	type: (text: string) => void;
	commit: () => void;
	cancel: () => void;
}

/**
 * Holds what is being typed until it is finished. Pressing the canvas removes the box before the
 * browser says it lost focus, so an unfinished draft is also saved when the box goes away.
 */
export function useDraft(value: string, onCommit: (text: string) => void): Draft {
	const [draft, setDraft] = useState<string | null>(null);
	const latest = useRef({ draft, value, onCommit });
	latest.current = { draft, value, onCommit };

	const commit = useRef((): void => {
		const current = latest.current;
		if (current.draft === null) return;
		latest.current = { ...current, draft: null };
		setDraft(null);
		if (current.draft !== current.value) current.onCommit(current.draft);
	}).current;

	useEffect(() => commit, [commit]);

	return {
		text: draft ?? value,
		isTyping: draft !== null,
		type: setDraft,
		commit,
		cancel: () => {
			latest.current = { ...latest.current, draft: null };
			setDraft(null);
		},
	};
}
