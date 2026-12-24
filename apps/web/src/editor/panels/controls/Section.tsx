import type { ReactElement, ReactNode } from 'react';
import styles from './controls.module.css';

export interface SectionProps {
	title?: string;
	/** Small buttons level with the title. */
	actions?: ReactNode;
	children: ReactNode;
}

export function Section({ title, actions, children }: SectionProps): ReactElement {
	return (
		<section className={styles.section} aria-label={title}>
			{(title || actions) && (
				<div className={styles.sectionHead}>
					{title && <h3>{title}</h3>}
					{actions}
				</div>
			)}
			{children}
		</section>
	);
}

export interface RowProps {
	label: string;
	children: ReactNode;
}

/** A label on the left with its control on the right. The control carries its own label too. */
export function Row({ label, children }: RowProps): ReactElement {
	return (
		<div className={styles.row}>
			<span className={styles.rowLabel} aria-hidden>
				{label}
			</span>
			<div className={styles.rowControl}>{children}</div>
		</div>
	);
}
