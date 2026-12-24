import type { ReactElement } from 'react';
import gridStyles from './ChartGrid.module.css';

const places = [1, 2, 3, 4, 5, 6];

/** Empty sheets where the charts will be, so nothing moves when they arrive. */
export function LoadingCharts(): ReactElement {
	return (
		<div role="status">
			<span className="visually-hidden">Loading your charts</span>
			<div className={gridStyles.grid} aria-hidden="true">
				{places.map((place) => (
					<div key={place} className={gridStyles.item}>
						<span className={gridStyles.sheet} />
						<span className={gridStyles.title}>&nbsp;</span>
					</div>
				))}
			</div>
		</div>
	);
}
