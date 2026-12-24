import { Check, CloudOff, LoaderCircle, Trash2 } from 'lucide-react';
import { type ReactElement, useEffect, useState } from 'react';
import { useEditor } from '../../state/EditorContext.ts';
import type { SaveState } from '../../state/sync.ts';
import styles from './topBar.module.css';

const showSavingAfterInMs = 500;

/** Most saves are over before anyone could read the word, and a flicker looks like a fault. */
function useSteadySaveState(): SaveState {
	const saveState = useEditor((state) => state.saveState);
	const [isSlow, setIsSlow] = useState(false);
	useEffect(() => {
		if (saveState !== 'saving') return;
		const timer = setTimeout(() => setIsSlow(true), showSavingAfterInMs);
		return () => {
			clearTimeout(timer);
			setIsSlow(false);
		};
	}, [saveState]);
	return saveState === 'saving' && !isSlow ? 'saved' : saveState;
}

const states = {
	saved: { icon: Check, text: 'Saved' },
	saving: { icon: LoaderCircle, text: 'Saving' },
	offline: { icon: CloudOff, text: 'Offline, changes kept here' },
	binned: { icon: Trash2, text: 'Moved to the bin' },
} as const;

export function SaveStatus(): ReactElement {
	const saveState = useSteadySaveState();
	const deleted = useEditor((state) => state.deletedElsewhere);
	const shown = deleted ? 'binned' : saveState;
	const { icon: Icon, text } = states[shown];
	return (
		<span className={styles.status} data-state={shown} role="status" title={text}>
			<Icon size={14} aria-hidden />
			<span>{text}</span>
		</span>
	);
}
