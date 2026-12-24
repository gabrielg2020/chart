import { FontStack } from '@chart/diagram';
import { type ReactElement, type ReactNode, useEffect, useRef } from 'react';
import { classNames } from '../../components/classNames.ts';
import { useTheme } from '../../theme/theme.ts';
import { ShapePicker } from '../panels/ShapePicker.tsx';
import { currentPage, useEditor, useViewport } from '../state/EditorContext.ts';
import { AgentNotice } from './AgentNotice.tsx';
import { Badges } from './Badges.tsx';
import styles from './Canvas.module.css';
import { useCanvasController, useCanvasUi } from './CanvasContext.ts';
import { CarriedShape } from './CarriedShape.tsx';
import { ContextMenu } from './ContextMenu.tsx';
import { Drawing } from './Drawing.tsx';
import { gridSpacing } from './grid.ts';
import { Overlay, worldTransform } from './Overlay.tsx';
import { ReadingCard } from './ReadingCard.tsx';
import { TextEditor } from './TextEditor.tsx';

/** Moves and scales the chart. The chart is passed in already drawn, so panning draws nothing. */
function World({ children }: { children: ReactNode }): ReactElement {
	const transform = useViewport((state) => worldTransform(state.viewport));
	return <g transform={transform}>{children}</g>;
}

const faintestGrid = 0.35;

function Grid(): ReactElement {
	const viewport = useViewport((state) => state.viewport);
	const spacing = gridSpacing(viewport.zoom) * viewport.zoom;
	return (
		<div
			className={styles.grid}
			style={{
				// From far away the dots are as big as the punctuation in the labels.
				opacity: Math.min(1, Math.max(faintestGrid, viewport.zoom)),
				backgroundSize: `${spacing}px ${spacing}px`,
				backgroundPosition: `${-viewport.x * viewport.zoom - spacing / 2}px ${-viewport.y * viewport.zoom - spacing / 2}px`,
			}}
		/>
	);
}

function Announcements(): ReactElement {
	const announcement = useCanvasUi((state) => state.announcement);
	return (
		<div className="visually-hidden" aria-live="assertive">
			{announcement}
		</div>
	);
}

function EmptyHint(): ReactElement | null {
	const isEmpty = useEditor((state) => {
		const page = currentPage(state);
		return Object.keys(page.nodes).length + Object.keys(page.edges).length === 0;
	});
	const readOnly = useEditor((state) => state.readOnly);
	const isIdle = useCanvasUi((state) => state.gesture === null && state.picker === null);
	if (!isEmpty || !isIdle) return null;
	return (
		<p className={styles.hint}>
			{readOnly ? 'This page is empty.' : 'Drag a shape in, or double-click anywhere to add one.'}
		</p>
	);
}

function Picker(): ReactElement | null {
	const picker = useCanvasUi((state) => state.picker);
	if (!picker) return null;
	const { at, from, onPick, onClose } = picker;
	return <ShapePicker at={at} onPick={onPick} onClose={onClose} {...(from ? { from } : {})} />;
}

export function Canvas(): ReactElement {
	const controller = useCanvasController();
	const { theme } = useTheme();
	const element = useRef<HTMLDivElement>(null);
	const page = useEditor(currentPage);
	const readOnly = useEditor((state) => state.readOnly);
	const editingId = useEditor((state) => state.editingText?.id ?? null);
	const drawnArea = useCanvasUi((state) => state.drawnArea);
	const cursor = useCanvasUi((state) => state.cursor);
	const isDropping = useCanvasUi((state) => state.gesture === 'drop');
	const routes = controller.routesFor(page);

	useEffect(() => {
		if (element.current) return controller.attach(element.current);
	}, [controller]);

	return (
		<>
			<div
				ref={element}
				className={styles.canvas}
				style={{ cursor }}
				data-testid="canvas"
				role="application"
				aria-label="Chart canvas"
				aria-roledescription={readOnly ? 'chart' : 'chart editor'}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the canvas takes keyboard commands
				tabIndex={0}
			>
				<Grid />
				<svg
					className={classNames(styles.drawing, isDropping && styles.dropping)}
					fontFamily={FontStack}
					textRendering="geometricPrecision"
					aria-label={page.name}
				>
					<World>
						<Drawing
							page={page}
							routes={routes}
							theme={theme}
							area={drawnArea}
							editingId={editingId}
						/>
					</World>
					<Overlay page={page} routes={routes} />
				</svg>
				<Badges page={page} routes={routes} />
				<TextEditor page={page} routes={routes} theme={theme} />
				<EmptyHint />
				<AgentNotice />
				<ReadingCard page={page} />
				<Announcements />
			</div>
			<Picker />
			<ContextMenu />
			<CarriedShape theme={theme} />
		</>
	);
}
