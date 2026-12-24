import type { ReactElement } from 'react';
import styles from './OpeningChart.module.css';

/** The empty canvas, so the chart appears on it rather than replacing a different screen. */
export function OpeningChart(): ReactElement {
	return (
		<main className={styles.canvas} aria-busy="true">
			<p className={styles.note}>Opening the chart</p>
		</main>
	);
}
