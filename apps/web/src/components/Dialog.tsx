import { X } from 'lucide-react';
import { type ReactElement, type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { IconButton } from './Button.tsx';
import styles from './Dialog.module.css';

export interface DialogProps {
	title: string;
	onClose: () => void;
	children: ReactNode;
	/** Buttons along the bottom, main one last. */
	actions?: ReactNode;
	size?: 'small' | 'medium' | 'large';
	/** Set when a stray click outside would lose something, such as a token shown once. */
	ignoreOutsideClicks?: boolean;
}

/**
 * Open for as long as it is rendered. Escape and a click outside both ask to close it. Starts on the
 * element with `data-autofocus`, if there is one, and gives focus back when it closes.
 */
export function Dialog({
	title,
	onClose,
	children,
	actions,
	size = 'small',
	ignoreOutsideClicks,
}: DialogProps): ReactElement {
	const dialog = useRef<HTMLDialogElement>(null);
	const titleId = useId();

	// Not `useEffect`: the browser only gives focus back if this closes before it leaves the page.
	useLayoutEffect(() => {
		const element = dialog.current;
		element?.showModal();
		// Without this the browser starts on the first button, which is Close.
		element?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
		return () => element?.close();
	}, []);

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes it from the keyboard
		<dialog
			ref={dialog}
			className={`${styles.dialog} ${styles[size]}`}
			aria-labelledby={titleId}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onClick={(event) => {
				if (event.target === dialog.current && !ignoreOutsideClicks) onClose();
			}}
		>
			<div className={styles.content}>
				<header className={styles.header}>
					<h2 id={titleId}>{title}</h2>
					<IconButton icon={X} label="Close" onClick={onClose} />
				</header>
				<div className={styles.body}>{children}</div>
				{actions && <footer className={styles.actions}>{actions}</footer>}
			</div>
		</dialog>
	);
}
