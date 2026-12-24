import type { ShapeDefinition } from '@chart/catalogue';
import type { Theme } from '@chart/diagram';
import {
	type DragEvent,
	type KeyboardEvent,
	memo,
	type ReactElement,
	useMemo,
	useRef,
} from 'react';
import { useTheme } from '../../../theme/theme.ts';
import { describeNamesakes } from '../logic/namesakes.ts';
import { noteShapeUsed } from '../logic/recentShapes.ts';
import { ProviderNames } from '../logic/shapeSections.ts';
import { ShapePreview } from './ShapePreview.tsx';
import styles from './shapes.module.css';

/** What a dragged shape carries, holding the shape's id. The canvas accepts it. */
const shapeDragType = 'application/x-chart-shape';

export interface ShapeGridProps {
	shapes: readonly ShapeDefinition[];
	label: string;
	/** Says whose each one is where names repeat. Not needed inside a single category. */
	tellApart?: boolean;
	onAdd: (shapeId: string) => void;
	/** Called when Up is pressed in the first row, to go back to the search box. */
	onLeaveTop?: () => void;
}

function tilesIn(grid: HTMLElement): HTMLElement[] {
	return [...grid.querySelectorAll<HTMLElement>('button')];
}

/** Shapes to drag or press. One stop for Tab, with the arrow keys moving inside it. */
export function ShapeGrid({
	shapes,
	label,
	tellApart = false,
	onAdd,
	onLeaveTop,
}: ShapeGridProps): ReactElement {
	const { theme } = useTheme();
	const descriptions = useMemo(
		() => (tellApart ? describeNamesakes(shapes) : null),
		[shapes, tellApart],
	);
	const grid = useRef<HTMLUListElement>(null);

	const handleKey = (event: KeyboardEvent): void => {
		if (!event.key.startsWith('Arrow') || !grid.current) return;
		event.preventDefault();
		event.stopPropagation();
		const tiles = tilesIn(grid.current);
		const top = tiles[0]?.offsetTop;
		const columns = tiles.filter((tile) => tile.offsetTop === top).length;
		const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key];
		const from = tiles.indexOf(document.activeElement as HTMLElement);
		if (from + (step ?? 0) < 0) onLeaveTop?.();
		else tiles[from + (step ?? 0)]?.focus();
	};

	return (
		<ul ref={grid} className={styles.grid} aria-label={label} onKeyDown={handleKey}>
			{shapes.map((shape, index) => (
				<ShapeTile
					key={shape.id}
					shape={shape}
					description={descriptions?.get(shape.id)}
					theme={theme}
					onAdd={onAdd}
					isTabStop={index === 0}
				/>
			))}
		</ul>
	);
}

interface ShapeTileProps {
	shape: ShapeDefinition;
	/** Shown under a name that another shape has too. */
	description: string | undefined;
	theme: Theme;
	onAdd: (shapeId: string) => void;
	isTabStop: boolean;
}

const ShapeTile = memo(function ShapeTile({
	shape,
	description,
	theme,
	onAdd,
	isTabStop,
}: ShapeTileProps): ReactElement {
	const startDrag = (event: DragEvent<HTMLElement>): void => {
		event.dataTransfer.setData(shapeDragType, shape.id);
		event.dataTransfer.effectAllowed = 'copy';
		const picture = event.currentTarget.querySelector('img, svg');
		if (picture) event.dataTransfer.setDragImage(picture, 16, 16);
	};
	return (
		<li>
			<button
				type="button"
				className={styles.tile}
				title={`${shape.name}\n${ProviderNames[shape.provider]}, ${shape.category}`}
				tabIndex={isTabStop ? 0 : -1}
				draggable
				onDragStart={startDrag}
				onDragEnd={(event) => {
					if (event.dataTransfer.dropEffect !== 'none') noteShapeUsed(shape.id);
				}}
				onClick={() => onAdd(shape.id)}
			>
				<ShapePreview shape={shape} theme={theme} size={32} />
				<span className={styles.tileName}>{shape.name}</span>
				{description && <span className={styles.tileDetail}>{description}</span>}
			</button>
		</li>
	);
});
