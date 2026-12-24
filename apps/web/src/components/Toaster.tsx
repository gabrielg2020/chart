import { X } from 'lucide-react';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import { Button, IconButton } from './Button.tsx';
import styles from './Toaster.module.css';
import { dismissToast, ToastStore } from './toasts.ts';

/** Rendered once, at the root. Call `showToast` from anywhere. */
export function Toaster(): ReactElement {
	const toasts = useStore(ToastStore, (state) => state.toasts);
	return (
		<div className={styles.stack} role="status">
			{toasts.map((toast) => (
				<div key={toast.id} className={styles.toast} data-tone={toast.tone}>
					<span className={styles.message}>{toast.message}</span>
					{toast.action && (
						<Button
							variant="quiet"
							onClick={() => {
								toast.action?.onSelect();
								dismissToast(toast.id);
							}}
						>
							{toast.action.label}
						</Button>
					)}
					<IconButton icon={X} label="Dismiss" onClick={() => dismissToast(toast.id)} />
				</div>
			))}
		</div>
	);
}
