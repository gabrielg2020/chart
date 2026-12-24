import type { ChartSummary } from '@chart/contract';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import styles from './ChartGrid.module.css';
import {
	BinButtons,
	type ChartItemActions,
	type ChartListProps,
	ChartMenuButton,
	chartAddress,
	LastEdit,
	SharedMark,
	Thumbnail,
	useChartContextMenu,
} from './ChartItem.tsx';

export function ChartGrid({ charts, actions }: ChartListProps): ReactElement {
	return (
		<ul className={styles.grid}>
			{charts.map((chart) => (
				<GridItem key={chart.id} chart={chart} actions={actions} />
			))}
		</ul>
	);
}

function GridItem({
	chart,
	actions,
}: {
	chart: ChartSummary;
	actions: ChartItemActions;
}): ReactElement {
	const { onContextMenu, menu } = useChartContextMenu(chart, actions);
	const inBin = chart.deletedAt !== null;
	const drawing = (
		<>
			<span className={styles.sheet}>
				<Thumbnail chart={chart} />
			</span>
			<span className={styles.title}>{chart.title}</span>
		</>
	);
	return (
		<li className={styles.item} data-in-bin={inBin || undefined} onContextMenu={onContextMenu}>
			{inBin ? (
				<div className={styles.open}>{drawing}</div>
			) : (
				<Link to={chartAddress(chart)} className={styles.open} draggable={false}>
					{drawing}
				</Link>
			)}
			<p className={styles.detail}>
				<span className={styles.edit}>
					<LastEdit chart={chart} />
				</span>
				<SharedMark chart={chart} />
			</p>
			{inBin ? (
				<BinButtons chart={chart} actions={actions} />
			) : (
				<div className={styles.more}>
					<ChartMenuButton chart={chart} actions={actions} />
				</div>
			)}
			{menu}
		</li>
	);
}
