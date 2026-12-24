import type { ReactElement, ReactNode } from 'react';
import styles from './PageMessage.module.css';

export interface PageMessageProps {
	title: string;
	children?: ReactNode;
	/** Buttons and links below the text. */
	actions?: ReactNode;
	/** Set when this is all the page holds, which makes the title its main heading. */
	wholePage?: boolean;
}

/** Fills an empty place with what happened and what to do about it. */
export function PageMessage({
	title,
	children,
	actions,
	wholePage,
}: PageMessageProps): ReactElement {
	const Title = wholePage ? 'h1' : 'h2';
	return (
		<div className={wholePage ? `${styles.message} ${styles.wholePage}` : styles.message}>
			<Title>{title}</Title>
			{children && <div className={styles.text}>{children}</div>}
			{actions && <div className={styles.actions}>{actions}</div>}
		</div>
	);
}
