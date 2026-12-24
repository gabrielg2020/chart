import type { ChartSummary } from '@chart/contract';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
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
import styles from './ChartRows.module.css';

export function ChartRows({ charts, actions }: ChartListProps): ReactElement {
	return (
		<ul className={styles.rows}>
			{charts.map((chart) => (
				<Row key={chart.id} chart={chart} actions={actions} />
			))}
		</ul>
	);
}

function Row({ chart, actions }: { chart: ChartSummary; actions: ChartItemActions }): ReactElement {
	const { onContextMenu, menu } = useChartContextMenu(chart, actions);
	const inBin = chart.deletedAt !== null;
	const name = (
		<>
			<span className={styles.sheet}>
				<Thumbnail chart={chart} />
			</span>
			<span className={styles.title}>{chart.title}</span>
			<SharedMark chart={chart} />
		</>
	);
	return (
		<li className={styles.row} data-in-bin={inBin || undefined} onContextMenu={onContextMenu}>
			{inBin ? (
				<div className={styles.open}>{name}</div>
			) : (
				<Link to={chartAddress(chart)} className={styles.open} draggable={false}>
					{name}
				</Link>
			)}
			<span className={styles.folder}>{chart.folder}</span>
			<p className={styles.detail}>
				<LastEdit chart={chart} />
			</p>
			<div className={styles.actions}>
				{inBin ? (
					<BinButtons chart={chart} actions={actions} />
				) : (
					<ChartMenuButton chart={chart} actions={actions} />
				)}
			</div>
			{menu}
		</li>
	);
}
