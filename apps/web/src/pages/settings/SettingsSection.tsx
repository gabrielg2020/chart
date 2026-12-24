import type { ReactElement, ReactNode } from 'react';
import styles from './SettingsPage.module.css';

export function SettingsSection({
	id,
	title,
	children,
}: {
	id: string;
	title: string;
	children: ReactNode;
}): ReactElement {
	return (
		<section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
			<h2 id={`${id}-title`}>{title}</h2>
			<div className={styles.content}>{children}</div>
		</section>
	);
}
