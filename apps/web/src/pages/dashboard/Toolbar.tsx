import {
	ArrowUpDown,
	ChevronDown,
	FileUp,
	LayoutGrid,
	List,
	Plus,
	Search,
	Settings,
	X,
} from 'lucide-react';
import { type ReactElement, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Button, IconButton } from '../../components/Button.tsx';
import { LinkButton } from '../../components/LinkButton.tsx';
import { Logo } from '../../components/Logo.tsx';
import { MenuButton, type MenuItem } from '../../components/Menu.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { type ChartOrder, ChartOrders, type Folder } from './chartLists.ts';
import styles from './Toolbar.module.css';
import {
	type ChartLayout,
	type DashboardView,
	type Place,
	placeAddress,
	placeName,
} from './useDashboardView.ts';

function orderName(order: ChartOrder, place: Place): string {
	if (order === 'name') return 'Name';
	return place.bin ? 'Last moved here' : 'Last edited';
}

export interface ToolbarProps {
	view: DashboardView;
	folders: Folder[];
	/** With no charts there is nothing to find or arrange, and the page itself offers what to do. */
	isFirstVisit: boolean;
	creating: boolean;
	onCreate: () => void;
	onImport: () => void;
}

export function Toolbar({
	view,
	folders,
	isFirstVisit,
	creating,
	onCreate,
	onImport,
}: ToolbarProps): ReactElement {
	const { place, order } = view;
	return (
		<header className={styles.toolbar}>
			<div className={styles.heading}>
				<span className={styles.mark}>
					<Logo />
				</span>
				<h1 className={styles.title}>{isFirstVisit ? 'Nothing drawn yet' : placeName(place)}</h1>
				<PlaceMenu place={place} folders={folders} />
				<LinkButton to="/settings" variant="quiet" icon={Settings} className={styles.settings}>
					<span className="visually-hidden">Settings</span>
				</LinkButton>
			</div>
			{!isFirstVisit && (
				<>
					<SearchField query={view.query} onChange={view.setQuery} />
					<div className={styles.arrange}>
						<MenuButton
							label="Sort by"
							align="end"
							items={ChartOrders.map((choice) => ({
								label: orderName(choice, place),
								checked: choice === order,
								onSelect: () => view.setOrder(choice),
							}))}
						>
							{(props) => (
								<Button
									variant="quiet"
									icon={ArrowUpDown}
									aria-label={`Sort by: ${orderName(order, place)}`}
									{...props}
								>
									<span className={styles.wide}>{orderName(order, place)}</span>
								</Button>
							)}
						</MenuButton>
						<Segmented<ChartLayout>
							label="Layout"
							options={[
								{ value: 'grid', label: 'Grid', icon: LayoutGrid },
								{ value: 'list', label: 'List', icon: List },
							]}
							value={view.layout}
							onChange={view.setLayout}
						/>
					</div>
					{!place.bin && (
						<div className={styles.add}>
							<Button icon={FileUp} aria-label="Import" onClick={onImport}>
								<span className={styles.wide}>Import</span>
							</Button>
							<Button variant="primary" icon={Plus} disabled={creating} onClick={onCreate}>
								New chart
							</Button>
						</div>
					)}
				</>
			)}
		</header>
	);
}

/** Stands in for the sidebar on a narrow screen. */
function PlaceMenu({ place, folders }: { place: Place; folders: Folder[] }): ReactElement {
	const navigate = useNavigate();
	const places: Place[] = [
		{ bin: false, folder: null },
		...folders.map(({ name }) => ({ bin: false, folder: name }) as const),
		{ bin: true },
	];
	const items = places.map<MenuItem>((choice) => ({
		label: placeName(choice),
		checked: placeAddress(choice) === placeAddress(place),
		onSelect: () => void navigate(placeAddress(choice)),
	}));
	return (
		<MenuButton label="Folders" items={items}>
			{(props) => (
				<button
					type="button"
					className={styles.places}
					aria-label={`${placeName(place)}, change folder`}
					{...props}
				>
					<span className={styles.placeName}>{placeName(place)}</span>
					<ChevronDown size={18} aria-hidden />
				</button>
			)}
		</MenuButton>
	);
}

function SearchField({
	query,
	onChange,
}: {
	query: string;
	onChange: (query: string) => void;
}): ReactElement {
	const field = useRef<HTMLInputElement>(null);

	useEffect(() => {
		const focus = (event: KeyboardEvent): void => {
			if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
			const target = event.target as HTMLElement;
			if (target.closest('input, textarea, dialog, [role="menu"]')) return;
			event.preventDefault();
			field.current?.select();
		};
		window.addEventListener('keydown', focus);
		return () => window.removeEventListener('keydown', focus);
	}, []);

	return (
		<search className={styles.search}>
			<Search size={16} aria-hidden />
			<input
				ref={field}
				aria-label="Search charts"
				aria-keyshortcuts="/"
				placeholder="Search charts"
				title="Press / to search"
				value={query}
				onChange={(event) => onChange(event.target.value)}
				onKeyDown={(event) => {
					if (event.key !== 'Escape') return;
					if (query) onChange('');
					else event.currentTarget.blur();
				}}
			/>
			{query && (
				<IconButton
					icon={X}
					label="Clear search"
					className={styles.clear}
					onClick={() => {
						onChange('');
						field.current?.focus();
					}}
				/>
			)}
		</search>
	);
}
