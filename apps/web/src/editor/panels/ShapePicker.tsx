import { type ShapeDefinition, searchShapes } from '@chart/catalogue';
import type { Point } from '@chart/diagram';
import { Search } from 'lucide-react';
import { type KeyboardEvent, type ReactElement, useId, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { classNames } from '../../components/classNames.ts';
import { Popover } from '../../components/Popover.tsx';
import { useTheme } from '../../theme/theme.ts';
import { currentPage, useEditor } from '../state/EditorContext.ts';
import { describeNamesakes } from './logic/namesakes.ts';
import { type PickerGroup, pickerSuggestions } from './logic/pickerSuggestions.ts';
import { noteShapeUsed, RecentShapesStore } from './logic/recentShapes.ts';
import { ProviderNames } from './logic/shapeSections.ts';
import styles from './ShapePicker.module.css';
import { ShapePreview } from './shapes/ShapePreview.tsx';

export interface ShapePickerProps {
	/** Window coordinates. */
	at: Point;
	onPick: (shapeId: string) => void;
	onClose: () => void;
	/** Shape to offer similar ones to. Left out, it is the selected shape. */
	from?: string;
	label?: string;
}

const resultLimit = 40;

/** A small list of shapes to search, for when a line is dropped on empty canvas. */
export function ShapePicker({
	at,
	onPick,
	onClose,
	from,
	label = 'Pick a shape',
}: ShapePickerProps): ReactElement {
	const { theme } = useTheme();
	const listId = useId();
	const list = useRef<HTMLDivElement>(null);
	const recentIds = useStore(RecentShapesStore, (state) => state.shapeIds);
	const selectedShape = useEditor((state) => {
		const [id] = state.selection;
		return id === undefined ? undefined : currentPage(state).nodes[id]?.shape;
	});
	const [query, setQuery] = useState('');
	const [active, setActive] = useState(0);

	const suggestions = useMemo(
		() => pickerSuggestions(recentIds, from ?? selectedShape),
		[recentIds, from, selectedShape],
	);
	const groups = useMemo(
		(): PickerGroup[] =>
			query.trim() === ''
				? suggestions
				: [{ title: '', shapes: searchShapes(query, { limit: resultLimit }) }],
		[query, suggestions],
	);
	const shapes = groups.flatMap((group) => group.shapes);
	const descriptions = describeNamesakes(shapes);
	const anchor = useMemo(
		() => ({ left: at.x, right: at.x, top: at.y, bottom: at.y }),
		[at.x, at.y],
	);

	const pick = (shape: ShapeDefinition): void => {
		noteShapeUsed(shape.id);
		onPick(shape.id);
	};

	const handleKey = (event: KeyboardEvent): void => {
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (step && shapes.length > 0) {
			event.preventDefault();
			const next = (active + step + shapes.length) % shapes.length;
			setActive(next);
			list.current?.querySelectorAll('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' });
		}
		const chosen = shapes[active];
		if (event.key === 'Enter' && chosen) {
			event.preventDefault();
			pick(chosen);
		}
	};

	return (
		<Popover anchor={anchor} label={label} onClose={onClose}>
			<div className={styles.picker}>
				<div className={styles.search}>
					<Search size={16} aria-hidden />
					<input
						type="text"
						role="combobox"
						aria-label={label}
						aria-expanded="true"
						aria-controls={listId}
						aria-activedescendant={shapes[active] ? `${listId}-${active}` : undefined}
						placeholder={label}
						autoComplete="off"
						spellCheck={false}
						data-autofocus
						value={query}
						onChange={(event) => {
							setQuery(event.target.value);
							setActive(0);
							list.current?.scrollTo({ top: 0 });
						}}
						onKeyDown={handleKey}
					/>
				</div>
				<div ref={list} id={listId} role="listbox" aria-label="Shapes" className={styles.list}>
					{groups.map((group, groupIndex) => {
						const before = groups.slice(0, groupIndex).flatMap((other) => other.shapes).length;
						return (
							// biome-ignore lint/a11y/useSemanticElements: a fieldset is not allowed in a listbox
							<div key={group.title} role="group" aria-label={group.title || 'Shapes found'}>
								{group.title && <div className={styles.title}>{group.title}</div>}
								{group.shapes.map((shape, index) => (
									// biome-ignore lint/a11y/useKeyWithClickEvents: the search box handles the keys
									// biome-ignore lint/a11y/useFocusableInteractive: focus stays in the search box
									<div
										key={shape.id}
										id={`${listId}-${before + index}`}
										role="option"
										aria-selected={before + index === active}
										className={classNames(
											styles.option,
											before + index === active && styles.active,
										)}
										onPointerMove={() => setActive(before + index)}
										onClick={() => pick(shape)}
									>
										<ShapePreview shape={shape} theme={theme} size={22} />
										<span className={styles.name}>{shape.name}</span>
										<span className={styles.provider}>
											{descriptions.get(shape.id) ?? ProviderNames[shape.provider]}
										</span>
									</div>
								))}
							</div>
						);
					})}
				</div>
				{shapes.length === 0 && (
					<p className={styles.nothing} role="status">
						No shapes match “{query}”.
					</p>
				)}
			</div>
		</Popover>
	);
}
