import { findShape, type ShapeDefinition, Shapes, searchShapes } from '@chart/catalogue';
import { ChevronRight, PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react';
import {
	type ReactElement,
	type ReactNode,
	useCallback,
	useDeferredValue,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import { useStore } from 'zustand';
import { Button, IconButton } from '../../components/Button.tsx';
import { classNames } from '../../components/classNames.ts';
import { Segmented, type SegmentedOption } from '../../components/Segmented.tsx';
import { useCanvasCommands } from '../canvas/index.ts';
import { useEditor } from '../state/EditorContext.ts';
import { noteShapeUsed, RecentShapesStore } from './logic/recentShapes.ts';
import {
	groupShapes,
	ProviderNames,
	type ShapeFilter,
	type ShapeSection,
	startsOpen,
} from './logic/shapeSections.ts';
import {
	focusShapeSearch,
	PanelStore,
	setPreferences,
	setSectionOpen,
	setSheet,
	useNarrow,
	usePanels,
} from './panelStore.ts';
import panel from './panels.module.css';
import { ShapeGrid } from './shapes/ShapeGrid.tsx';
import styles from './shapes/shapes.module.css';
import { usePanelFocus } from './usePanelFocus.ts';

const filters: SegmentedOption<ShapeFilter>[] = [
	{ value: 'all', label: 'All' },
	{ value: 'aws', label: 'AWS' },
	{ value: 'gcp', label: 'Google Cloud' },
];
const recentToShow = 6;
const resultsAtFirst = 60;

const sections = groupShapes(Shapes);

/** Every shape in the catalogue, to search, browse, drag to the canvas or press to add. */
export function ShapePanel(): ReactElement | null {
	const readOnly = useEditor((state) => state.readOnly);
	const collapsed = usePanels((state) => state.shapesCollapsed);
	const sheetOpen = usePanels((state) => state.sheet === 'shapes');
	const narrow = useNarrow();
	const focus = usePanelFocus();
	if (readOnly) return null;
	if (collapsed && !narrow) return <CollapsedShapes />;
	return (
		<aside
			className={classNames(panel.side, panel.left)}
			aria-label="Shapes"
			data-open={sheetOpen}
			inert={narrow && !sheetOpen}
			{...focus}
		>
			<ShapeLibrary narrow={narrow} />
		</aside>
	);
}

function CollapsedShapes(): ReactElement {
	const focus = usePanelFocus();
	return (
		<aside className={classNames(panel.rail, panel.left)} aria-label="Shapes" {...focus}>
			<IconButton
				icon={PanelLeftOpen}
				label="Show shapes"
				onClick={() => setPreferences({ shapesCollapsed: false })}
			/>
			<IconButton icon={Search} label="Search shapes" shortcut="/" onClick={focusShapeSearch} />
		</aside>
	);
}

function ShapeLibrary({ narrow }: { narrow: boolean }): ReactElement {
	const canvas = useCanvasCommands();
	const filter = usePanels((state) => state.shapeFilter);
	const searchWanted = usePanels((state) => state.searchWanted);
	const search = useRef<HTMLInputElement>(null);
	const body = useRef<HTMLDivElement>(null);
	const [query, setQuery] = useState('');
	const searchedFor = useDeferredValue(query.trim());

	useEffect(() => {
		if (!searchWanted) return;
		PanelStore.setState({ searchWanted: false });
		search.current?.focus();
		search.current?.select();
	}, [searchWanted]);

	const add = useCallback(
		(shapeId: string): void => {
			noteShapeUsed(shapeId);
			canvas.addShape(shapeId);
			if (narrow) setSheet(null);
		},
		[canvas, narrow],
	);

	const find = useCallback(
		(text: string): ShapeDefinition[] =>
			searchShapes(text, filter === 'all' ? {} : { provider: filter }),
		[filter],
	);
	const results = useMemo(
		() => (searchedFor === '' ? null : find(searchedFor)),
		[searchedFor, find],
	);
	const addFirst = (): void => {
		// Not `results`, which fast typing leaves a few letters behind.
		const first = query.trim() === '' ? undefined : find(query.trim())[0];
		if (first) add(first.id);
	};

	return (
		<>
			<div className={styles.head}>
				<div className={styles.search}>
					<Search size={16} aria-hidden />
					<input
						ref={search}
						type="search"
						aria-label="Search shapes"
						placeholder="Search shapes"
						autoComplete="off"
						spellCheck={false}
						value={query}
						onChange={(event) => {
							setQuery(event.target.value);
							body.current?.scrollTo({ top: 0 });
						}}
						onKeyDown={(event) => {
							if (event.key === 'Enter') {
								addFirst();
							} else if (event.key === 'ArrowDown') {
								event.preventDefault();
								body.current?.querySelector<HTMLElement>('ul button')?.focus();
							} else if (event.key === 'Escape') {
								// The first press clears the search, and the next goes back to the canvas.
								if (query === '') return;
								event.stopPropagation();
								setQuery('');
							}
						}}
					/>
					{query === '' ? (
						<kbd aria-hidden>/</kbd>
					) : (
						<button
							type="button"
							aria-label="Clear search"
							onClick={() => {
								setQuery('');
								search.current?.focus();
							}}
						>
							<X size={14} aria-hidden />
						</button>
					)}
				</div>
				{narrow ? (
					<IconButton icon={X} label="Close shapes" onClick={() => setSheet(null)} />
				) : (
					<IconButton
						icon={PanelLeftClose}
						label="Hide shapes"
						onClick={() => setPreferences({ shapesCollapsed: true })}
					/>
				)}
			</div>
			<Segmented
				label="Show shapes from"
				className={styles.filter}
				options={filters}
				value={filter}
				onChange={(shapeFilter) => setPreferences({ shapeFilter })}
			/>
			<div ref={body} className={styles.body}>
				{results ? (
					<SearchResults
						key={`${filter} ${searchedFor}`}
						query={searchedFor}
						results={results}
						filtered={filter !== 'all'}
						onAdd={add}
						onLeaveTop={() => search.current?.focus()}
					/>
				) : (
					<ShapeSections filter={filter} onAdd={add} />
				)}
			</div>
		</>
	);
}

interface SearchResultsProps {
	query: string;
	results: ShapeDefinition[];
	filtered: boolean;
	onAdd: (shapeId: string) => void;
	onLeaveTop: () => void;
}

function SearchResults({
	query,
	results,
	filtered,
	onAdd,
	onLeaveTop,
}: SearchResultsProps): ReactElement {
	const [showAll, setShowAll] = useState(false);
	if (results.length === 0) {
		return (
			<div className={styles.nothing} role="status">
				<p>No shapes match “{query}”.</p>
				{filtered && (
					<Button onClick={() => setPreferences({ shapeFilter: 'all' })}>Search everything</Button>
				)}
			</div>
		);
	}
	const shown = showAll ? results : results.slice(0, resultsAtFirst);
	return (
		<>
			<p className="visually-hidden" role="status">
				{results.length === 1 ? '1 shape' : `${results.length} shapes`}
			</p>
			<ShapeGrid
				shapes={shown}
				label="Shapes found"
				tellApart
				onAdd={onAdd}
				onLeaveTop={onLeaveTop}
			/>
			{shown.length < results.length && (
				<Button variant="quiet" className={styles.showAll} onClick={() => setShowAll(true)}>
					Show all {results.length}
				</Button>
			)}
		</>
	);
}

interface ShapeSectionsProps {
	filter: ShapeFilter;
	onAdd: (shapeId: string) => void;
}

function ShapeSections({ filter, onAdd }: ShapeSectionsProps): ReactElement {
	const recentIds = useStore(RecentShapesStore, (state) => state.shapeIds);
	const recent = recentIds
		.flatMap((id) => findShape(id) ?? [])
		.filter((shape) => filter === 'all' || shape.provider === filter)
		.slice(0, recentToShow);
	const shown = sections.filter(({ provider }) => filter === 'all' || provider === filter);
	return (
		<>
			{recent.length > 0 && (
				<Foldable sectionKey="recent" title="Recently used" level="section">
					<ShapeGrid shapes={recent} label="Recently used" tellApart onAdd={onAdd} />
				</Foldable>
			)}
			{shown.map((section) => (
				<ProviderSection key={section.provider} section={section} onAdd={onAdd} />
			))}
		</>
	);
}

function ProviderSection({
	section,
	onAdd,
}: {
	section: ShapeSection;
	onAdd: (shapeId: string) => void;
}): ReactElement {
	return (
		<Foldable sectionKey={section.provider} title={ProviderNames[section.provider]} level="section">
			{section.categories.map((category) => (
				<Foldable
					key={category.key}
					sectionKey={category.key}
					title={category.name}
					count={category.shapes.length}
					level="category"
				>
					<ShapeGrid shapes={category.shapes} label={category.name} onAdd={onAdd} />
				</Foldable>
			))}
		</Foldable>
	);
}

interface FoldableProps {
	/** What is remembered when it is opened or closed. */
	sectionKey: string;
	title: string;
	count?: number;
	level: 'section' | 'category';
	children: ReactNode;
}

function Foldable({ sectionKey, title, count, level, children }: FoldableProps): ReactElement {
	const open = usePanels((state) => state.openSections[sectionKey]) ?? startsOpen(sectionKey);
	const Heading = level === 'section' ? 'h3' : 'h4';
	return (
		<section className={styles[level]}>
			<Heading className={styles.heading}>
				<button
					type="button"
					aria-expanded={open}
					onClick={() => setSectionOpen(sectionKey, !open)}
				>
					<ChevronRight size={14} aria-hidden />
					<span>{title}</span>
					{count !== undefined && <span className={styles.count}>{count}</span>}
				</button>
			</Heading>
			{open && <div className={styles.content}>{children}</div>}
		</section>
	);
}
