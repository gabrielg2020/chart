import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { userMessageFor } from '../../api/client.ts';
import { Button } from '../../components/Button.tsx';
import styles from './AccessList.module.css';

export interface AccessListProps<Item extends { id: string }> {
	query: UseQueryResult<Item[]>;
	/** Shown when there is nothing in the list. */
	empty: string;
	title: (item: Item) => ReactNode;
	detail: (item: Item) => ReactNode;
	action: (item: Item) => ReactNode;
}

/** Tokens, connected apps and devices all read the same way: what it is, when it was used, end it. */
export function AccessList<Item extends { id: string }>({
	query,
	empty,
	title,
	detail,
	action,
}: AccessListProps<Item>): ReactElement {
	if (query.isPending) return <p className={styles.quiet}>Loading</p>;
	if (!query.data) {
		return (
			<div className={styles.failed}>
				<p>{userMessageFor(query.error)}</p>
				<Button onClick={() => void query.refetch()}>Try again</Button>
			</div>
		);
	}
	if (query.data.length === 0) return <p className={styles.quiet}>{empty}</p>;
	return (
		<ul className={styles.list}>
			{query.data.map((item) => (
				<li key={item.id} className={styles.item}>
					<div className={styles.text}>
						<strong className={styles.title}>{title(item)}</strong>
						<span className={styles.detail}>{detail(item)}</span>
					</div>
					{action(item)}
				</li>
			))}
		</ul>
	);
}
