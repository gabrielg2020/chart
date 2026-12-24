import type { ChartSummary } from '@chart/contract';
import {
	Copy,
	Ellipsis,
	ExternalLink,
	FolderInput,
	Link as LinkIcon,
	PencilLine,
	Trash2,
} from 'lucide-react';
import { type MouseEvent, type ReactElement, useState } from 'react';
import { thumbnailAddress } from '../../api/client.ts';
import { Button, IconButton } from '../../components/Button.tsx';
import { Menu, MenuButton, type MenuItem } from '../../components/Menu.tsx';
import { TimeAgo } from '../../components/TimeAgo.tsx';
import { useTheme } from '../../theme/theme.ts';
import styles from './ChartItem.module.css';

export interface ChartItemActions {
	rename: (chart: ChartSummary) => void;
	move: (chart: ChartSummary) => void;
	duplicate: (chart: ChartSummary) => void;
	moveToBin: (chart: ChartSummary) => void;
	restore: (chart: ChartSummary) => void;
	deleteForever: (chart: ChartSummary) => void;
}

export interface ChartListProps {
	charts: ChartSummary[];
	actions: ChartItemActions;
}

export function chartAddress(chart: ChartSummary): string {
	return `/charts/${chart.id}`;
}

function menuItems(chart: ChartSummary, actions: ChartItemActions): MenuItem[] {
	return [
		{
			label: 'Open in new tab',
			icon: ExternalLink,
			onSelect: () => window.open(chartAddress(chart), '_blank', 'noopener'),
		},
		'divider',
		{ label: 'Rename', icon: PencilLine, onSelect: () => actions.rename(chart) },
		{ label: 'Move to folder', icon: FolderInput, onSelect: () => actions.move(chart) },
		{ label: 'Duplicate', icon: Copy, onSelect: () => actions.duplicate(chart) },
		'divider',
		{ label: 'Move to bin', icon: Trash2, onSelect: () => actions.moveToBin(chart) },
	];
}

export function ChartMenuButton({
	chart,
	actions,
}: {
	chart: ChartSummary;
	actions: ChartItemActions;
}): ReactElement {
	return (
		<MenuButton label={chart.title} align="end" items={menuItems(chart, actions)}>
			{(props) => (
				<IconButton
					icon={Ellipsis}
					label={`More for ${chart.title}`}
					title="More"
					className={styles.more}
					{...props}
				/>
			)}
		</MenuButton>
	);
}

/** Opens the same menu where the pointer is. */
export function useChartContextMenu(
	chart: ChartSummary,
	actions: ChartItemActions,
): { onContextMenu: (event: MouseEvent) => void; menu: ReactElement | null } {
	const [at, setAt] = useState<{ x: number; y: number } | null>(null);
	return {
		onContextMenu: (event) => {
			if (chart.deletedAt !== null) return;
			event.preventDefault();
			// So that focus comes back here, whatever was clicked to open it.
			event.currentTarget
				.querySelector<HTMLElement>('[aria-haspopup="menu"]')
				?.focus({ preventScroll: true });
			setAt({ x: event.clientX, y: event.clientY });
		},
		menu: at && (
			<Menu
				at={at}
				items={menuItems(chart, actions)}
				label={chart.title}
				onClose={() => setAt(null)}
			/>
		),
	};
}

export function BinButtons({
	chart,
	actions,
}: {
	chart: ChartSummary;
	actions: ChartItemActions;
}): ReactElement {
	return (
		<div className={styles.binButtons}>
			<Button aria-label={`Restore ${chart.title}`} onClick={() => actions.restore(chart)}>
				Restore
			</Button>
			<Button
				variant="danger"
				aria-label={`Delete ${chart.title} for good`}
				onClick={() => actions.deleteForever(chart)}
			>
				Delete for good
			</Button>
		</div>
	);
}

export function Thumbnail({ chart }: { chart: ChartSummary }): ReactElement {
	const { theme } = useTheme();
	const address = thumbnailAddress(chart, theme);
	const [failed, setFailed] = useState<string | null>(null);
	if (chart.nodeCount + chart.edgeCount === 0)
		return <span className={styles.noPicture}>Blank</span>;
	if (failed === address) return <span className={styles.noPicture}>No preview</span>;
	return (
		<img
			className={styles.picture}
			src={address}
			alt=""
			loading="lazy"
			decoding="async"
			draggable={false}
			onError={() => setFailed(address)}
		/>
	);
}

/** When it last changed, starting with the agent's name when it was one. */
export function LastEdit({ chart }: { chart: ChartSummary }): ReactElement {
	if (chart.deletedAt !== null) {
		return (
			<>
				Moved here <TimeAgo time={chart.deletedAt} />
			</>
		);
	}
	const { kind, name } = chart.lastEditedBy;
	if (kind === 'owner') {
		return (
			<>
				Edited <TimeAgo time={chart.updatedAt} />
			</>
		);
	}
	return (
		<span className={styles.byAgent}>
			<span className="visually-hidden">Edited by </span>
			<span className={styles.agent} title={name}>
				{name}
			</span>{' '}
			<TimeAgo time={chart.updatedAt} />
		</span>
	);
}

export function SharedMark({ chart }: { chart: ChartSummary }): ReactElement | null {
	if (!chart.shared) return null;
	return (
		<span className={styles.shared} title="Anyone with the link can look at this chart">
			<LinkIcon size={13} aria-hidden />
			<span className="visually-hidden">Shared with a link</span>
		</span>
	);
}
