import { Files, Folder as FolderIcon, type LucideIcon, Settings, Trash2 } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { Logo } from '../../components/Logo.tsx';
import type { Folder } from './chartLists.ts';
import styles from './Sidebar.module.css';
import { type Place, placeAddress } from './useDashboardView.ts';

export interface SidebarProps {
	place: Place;
	folders: Folder[];
	/** Null until known. */
	chartCount: number | null;
	binCount: number | null;
}

/** Hidden on a narrow screen, where the page heading opens the same list as a menu. */
export function Sidebar({ place, folders, chartCount, binCount }: SidebarProps): ReactElement {
	return (
		<div className={styles.sidebar}>
			<Link to="/" className={styles.home}>
				<Logo />
				Chart
			</Link>
			<nav aria-label="Folders" className={styles.places}>
				<PlaceLink
					to={{ bin: false, folder: null }}
					current={!place.bin && place.folder === null}
					icon={Files}
					name="All charts"
					count={chartCount}
				/>
				{folders.map(({ name, count }) => (
					<PlaceLink
						key={name}
						to={{ bin: false, folder: name }}
						current={!place.bin && place.folder === name}
						icon={FolderIcon}
						name={name}
						count={count}
					/>
				))}
				<hr className={styles.divider} />
				<PlaceLink
					to={{ bin: true }}
					current={place.bin}
					icon={Trash2}
					name="Bin"
					count={binCount}
				/>
			</nav>
			<Link to="/settings" className={styles.place}>
				<Settings size={16} aria-hidden />
				<span className={styles.name}>Settings</span>
			</Link>
		</div>
	);
}

function PlaceLink({
	to,
	current,
	icon: Icon,
	name,
	count,
}: {
	to: Place;
	current: boolean;
	icon: LucideIcon;
	name: string;
	count: number | null;
}): ReactElement {
	return (
		<Link
			to={placeAddress(to)}
			className={styles.place}
			aria-current={current ? 'page' : undefined}
		>
			<Icon size={16} aria-hidden />
			<span className={styles.name} title={name}>
				{name}
			</span>
			{count !== null && count > 0 && <span className={styles.count}>{count}</span>}
		</Link>
	);
}
