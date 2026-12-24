import { Check, Copy } from 'lucide-react';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { Button } from './Button.tsx';
import styles from './CopyField.module.css';
import { copyText } from './copyText.ts';

export interface CopyFieldProps {
	label: string;
	hideLabel?: boolean;
	value: string;
	hint?: string;
	/** Puts the focus on the copy button when a dialog opens. */
	focusFirst?: boolean;
}

const confirmForInMs = 2_000;

/** Text to take elsewhere: a link, a token, a command. Long text wraps so all of it can be read. */
export function CopyField({
	label,
	hideLabel,
	value,
	hint,
	focusFirst,
}: CopyFieldProps): ReactElement {
	const text = useRef<HTMLElement>(null);
	const [state, setState] = useState<'idle' | 'copied' | 'refused'>('idle');

	useEffect(() => {
		if (state !== 'copied') return;
		const timer = setTimeout(() => setState('idle'), confirmForInMs);
		return () => clearTimeout(timer);
	}, [state]);

	const selectAll = (): void => {
		if (text.current) window.getSelection()?.selectAllChildren(text.current);
	};

	const copy = async (): Promise<void> => {
		const copied = await copyText(value);
		if (!copied) selectAll();
		setState(copied ? 'copied' : 'refused');
	};

	return (
		<div className={styles.field}>
			<span className={hideLabel ? 'visually-hidden' : styles.label}>{label}</span>
			<div className={styles.box}>
				<code ref={text} className={styles.value}>
					{value}
				</code>
				<Button
					variant="quiet"
					className={styles.copy}
					icon={state === 'copied' ? Check : Copy}
					aria-label={`Copy ${label.toLowerCase()}`}
					data-autofocus={focusFirst || undefined}
					onClick={() => void copy()}
				>
					{state === 'copied' ? 'Copied' : 'Copy'}
				</Button>
			</div>
			<span className="visually-hidden" role="status">
				{state === 'copied' ? 'Copied' : ''}
			</span>
			{(hint || state === 'refused') && (
				<p className={styles.hint}>
					{state === 'refused'
						? 'Your browser would not copy it. It is selected, so copy it from the keyboard.'
						: hint}
				</p>
			)}
		</div>
	);
}
