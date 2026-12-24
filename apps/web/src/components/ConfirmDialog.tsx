import type { ReactElement, ReactNode } from 'react';
import { useState } from 'react';
import { userMessageFor } from '../api/ApiError.ts';
import { Button } from './Button.tsx';
import styles from './ConfirmDialog.module.css';
import { Dialog } from './Dialog.tsx';

export interface ConfirmDialogProps {
	title: string;
	/** What will happen, and whether it can be undone. */
	children: ReactNode;
	/** Names the action, such as `Delete for good`. */
	confirmLabel: string;
	onConfirm: () => Promise<unknown>;
	onClose: () => void;
}

/** Asks before something that cannot be undone. Stays open and explains if it fails. */
export function ConfirmDialog({
	title,
	children,
	confirmLabel,
	onConfirm,
	onClose,
}: ConfirmDialogProps): ReactElement {
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	const confirm = async (): Promise<void> => {
		setBusy(true);
		setProblem(null);
		try {
			await onConfirm();
			onClose();
		} catch (error) {
			setProblem(userMessageFor(error));
			setBusy(false);
		}
	};

	return (
		<Dialog
			title={title}
			onClose={onClose}
			actions={
				<>
					<Button onClick={onClose}>Cancel</Button>
					<Button variant="danger" disabled={busy} onClick={() => void confirm()}>
						{confirmLabel}
					</Button>
				</>
			}
		>
			<div className={styles.text}>{children}</div>
			{problem && (
				<p role="alert" className={styles.problem}>
					{problem}
				</p>
			)}
		</Dialog>
	);
}
