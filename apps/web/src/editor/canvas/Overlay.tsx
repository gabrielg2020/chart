import {
	type ChartEdge,
	type ChartNode,
	type EdgeRoute,
	edgeTextLayout,
	type Id,
	inflateRect,
	nodeAnchor,
	nodeRect,
	type Page,
	type Rect,
	type RouteMap,
	type Side,
	Sides,
	unionRects,
} from '@chart/diagram';
import { type ReactElement, useId, useMemo } from 'react';
import { classNames } from '../../components/classNames.ts';
import { useEditor, useViewport } from '../state/EditorContext.ts';
import type { EditorState } from '../state/editorStore.ts';
import { toScreenPoint, type Viewport } from '../state/viewport.ts';
import { runGrips } from './bends.ts';
import { useCanvasUi } from './CanvasContext.ts';
import { connectionPoint } from './connect.ts';
import { openSides } from './handles.ts';
import styles from './Overlay.module.css';
import { handlePoint, visibleHandles } from './resize.ts';

export interface OverlayProps {
	page: Page;
	routes: RouteMap;
}

function toScreenRect(viewport: Viewport, rect: Rect): Rect {
	const { x, y } = toScreenPoint(viewport, rect);
	return { x, y, width: rect.width * viewport.zoom, height: rect.height * viewport.zoom };
}

function Box({
	rect,
	className,
	radius,
}: {
	rect: Rect;
	className?: string | undefined;
	radius?: number;
}): ReactElement {
	return <rect {...rect} rx={radius} className={className} />;
}

function outlineRect(viewport: Viewport, node: ChartNode, gap = 0): Rect {
	return inflateRect(toScreenRect(viewport, nodeRect(node)), gap);
}

/**
 * Lines drawn over a route keep their thickness at any zoom, so they live in chart units. They
 * leave a gap for the text on the line, which would be hard to read through them.
 */
function RouteOutline({
	edge,
	route,
	className,
}: {
	edge: ChartEdge | undefined;
	route: EdgeRoute;
	className?: string | undefined;
}): ReactElement {
	const clipId = useId();
	const covers = edge ? edgeTextLayout(edge, route).covers : null;
	const path = <path d={route.path} className={className} vectorEffect="non-scaling-stroke" />;
	if (!covers) return path;
	const { x, y, width, height } = inflateRect(covers, 3);
	return (
		<g clipPath={`url(#${clipId})`}>
			<clipPath id={clipId}>
				<path
					clipRule="evenodd"
					d={`M-1e6-1e6H1e6V1e6H-1e6ZM${x} ${y}h${width}v${height}h${-width}Z`}
				/>
			</clipPath>
			{path}
		</g>
	);
}

function useWorldTransform(): string {
	return useViewport(({ viewport: { x, y, zoom } }) => worldTransform({ x, y, zoom }));
}

export function worldTransform({ x, y, zoom }: Viewport): string {
	return `translate(${-x * zoom} ${-y * zoom}) scale(${zoom})`;
}

function Highlights({ page, routes }: OverlayProps): ReactElement | null {
	const highlights = useEditor((state) => state.highlights);
	const viewport = useViewport((state) => state.viewport);
	const transform = useWorldTransform();
	if (highlights.size === 0) return null;
	return (
		<g data-testid="highlights">
			{[...highlights].map((id) => {
				const node = page.nodes[id];
				if (node) {
					const rect = outlineRect(viewport, node, 5);
					return <Box key={id} rect={rect} radius={7} className={styles.highlight} />;
				}
				const route = routes.get(id);
				return (
					route && (
						<g key={id} transform={transform}>
							<RouteOutline edge={page.edges[id]} route={route} className={styles.highlightLine} />
						</g>
					)
				);
			})}
		</g>
	);
}

function Hovered({ page, routes }: OverlayProps): ReactElement | null {
	const hovered = useCanvasUi((state) => state.hovered);
	const isSelected = useEditor((state) => hovered !== null && state.selection.has(hovered));
	const viewport = useViewport((state) => state.viewport);
	const transform = useWorldTransform();
	if (hovered === null || isSelected) return null;
	const node = page.nodes[hovered];
	if (node) return <Box rect={outlineRect(viewport, node)} radius={2} className={styles.hovered} />;
	const route = routes.get(hovered);
	return route ? (
		<g transform={transform}>
			<RouteOutline edge={page.edges[hovered]} route={route} className={styles.hoveredLine} />
		</g>
	) : null;
}

function Selected({ page, routes }: OverlayProps): ReactElement {
	const selection = useEditor((state) => state.selection);
	const viewport = useViewport((state) => state.viewport);
	const transform = useWorldTransform();
	const isMoving = useCanvasUi((state) => state.gesture === 'move');
	return (
		<g>
			{[...selection].map((id) => {
				const node = page.nodes[id];
				if (node) {
					return (
						<Box
							key={id}
							rect={outlineRect(viewport, node)}
							className={classNames(
								styles.selected,
								node.locked && styles.locked,
								isMoving && styles.faint,
							)}
						/>
					);
				}
				const route = routes.get(id);
				return (
					route && (
						<g key={id} transform={transform}>
							<RouteOutline edge={page.edges[id]} route={route} className={styles.selectedLine} />
						</g>
					)
				);
			})}
		</g>
	);
}

/** A dashed box around the group being looked inside, or around everything selected. */
function GroupOutline({ page }: { page: Page }): ReactElement | null {
	const insideGroup = useCanvasUi((state) => state.insideGroup);
	const selection = useEditor((state) => state.selection);
	const viewport = useViewport((state) => state.viewport);
	const members =
		insideGroup === null
			? [...selection].flatMap((id) => page.nodes[id] ?? [])
			: Object.values(page.nodes).filter((node) => node.groupId === insideGroup);
	const bounds = members.length > 1 ? unionRects(members.map(nodeRect)) : null;
	if (!bounds) return null;
	const gap = insideGroup === null ? 0 : 6;
	return (
		<Box
			rect={inflateRect(toScreenRect(viewport, bounds), gap)}
			className={insideGroup === null ? styles.together : styles.group}
		/>
	);
}

const handleSize = 9;

function ResizeHandles({ box }: { box: Rect }): ReactElement {
	const viewport = useViewport((state) => state.viewport);
	const rect = toScreenRect(viewport, box);
	return (
		<g>
			{visibleHandles(rect).map((handle) => {
				const { x, y } = handlePoint(rect, handle);
				return (
					<rect
						key={handle}
						data-handle={handle}
						x={x - handleSize / 2}
						y={y - handleSize / 2}
						width={handleSize}
						height={handleSize}
						rx={2}
						className={styles.handle}
					/>
				);
			})}
		</g>
	);
}

function LineHandles({ edge, route }: { edge: ChartEdge; route: EdgeRoute }): ReactElement {
	const viewport = useViewport((state) => state.viewport);
	const ends = [route.points[0], route.points.at(-1)].filter((point) => point !== undefined);
	const bends = edge.routing === 'orthogonal' ? [] : edge.waypoints;
	return (
		<g>
			{runGrips(edge, route, viewport.zoom).map(({ at, isUpright, isHeld }) => {
				const { x, y } = toScreenPoint(viewport, at);
				const size = isUpright ? { width: 5, height: 14 } : { width: 14, height: 5 };
				return (
					<rect
						key={`${at.x} ${at.y}`}
						x={x - size.width / 2}
						y={y - size.height / 2}
						{...size}
						rx={2.5}
						className={classNames(styles.grip, isHeld && styles.held)}
					/>
				);
			})}
			{bends.map((bend, index) => {
				const { x, y } = toScreenPoint(viewport, bend);
				// biome-ignore lint/suspicious/noArrayIndexKey: bends are only told apart by their order
				return <circle key={index} cx={x} cy={y} r={4} className={styles.bend} />;
			})}
			{ends.map((end, index) => {
				const { x, y } = toScreenPoint(viewport, end);
				const name = index === 0 ? 'source' : 'target';
				return (
					<circle
						key={name}
						data-line-end={name}
						cx={x}
						cy={y}
						r={5.5}
						className={styles.lineEnd}
					/>
				);
			})}
		</g>
	);
}

function soleId(state: EditorState): Id | null {
	const [id] = state.selection;
	return state.selection.size === 1 && id !== undefined ? id : null;
}

function SelectionHandles({ page, routes }: OverlayProps): ReactElement | null {
	const selection = useEditor((state) => state.selection);
	const only = useEditor(soleId);
	const isHidden = useEditor((state) => state.readOnly || state.editingText !== null);
	const isDragging = useCanvasUi(
		({ gesture }) =>
			gesture !== null && gesture !== 'pan' && gesture !== 'pinch' && gesture !== 'marquee',
	);
	const box = useMemo(
		() =>
			unionRects(
				[...selection].flatMap((id) => {
					const node = page.nodes[id];
					return node && !node.locked ? nodeRect(node) : [];
				}),
			),
		[selection, page],
	);
	if (isHidden || isDragging) return null;
	if (box) return <ResizeHandles box={box} />;
	const edge = only === null ? undefined : page.edges[only];
	const route = edge && routes.get(edge.id);
	if (!edge || !route || edge.locked) return null;
	return <LineHandles edge={edge} route={route} />;
}

function ConnectionPoints({ page }: { page: Page }): ReactElement | null {
	const connectable = useCanvasUi((state) => state.connectable);
	const hoveredSide = useCanvasUi((state) => state.hoveredSide);
	const isHidden = useEditor((state) => state.readOnly || state.editingText !== null);
	const viewport = useViewport((state) => state.viewport);
	const node = connectable === null ? undefined : page.nodes[connectable];
	if (!node || isHidden) return null;
	return (
		<g>
			{openSides(page, node, viewport.zoom).map((side) => {
				const { x, y } = toScreenPoint(viewport, connectionPoint(node, side, viewport.zoom));
				const isHovered = side === hoveredSide;
				return (
					<g key={side} data-connection-point={side} transform={`translate(${x} ${y})`}>
						<circle
							r={isHovered ? 8 : 4.5}
							className={classNames(styles.connectionPoint, isHovered && styles.active)}
						/>
						{isHovered && <Arrow side={side} />}
					</g>
				);
			})}
		</g>
	);
}

const turns: Record<Side, number> = { right: 0, bottom: 90, left: 180, top: 270 };

function Arrow({ side }: { side: Side }): ReactElement {
	return (
		<path
			d="M-3.5 0H3.5M0.5 -3L3.5 0L0.5 3"
			transform={`rotate(${turns[side]})`}
			className={styles.arrow}
		/>
	);
}

/** Shows what a line would join: the whole shape, or one spot on its outline. */
function ConnectTargetView({ page }: { page: Page }): ReactElement | null {
	const target = useCanvasUi((state) => state.connectTarget);
	const viewport = useViewport((state) => state.viewport);
	const node = target && page.nodes[target.nodeId];
	if (!target || !node) return null;
	const at = toScreenPoint(viewport, target.at);
	return (
		<g>
			<Box
				rect={outlineRect(viewport, node, 3)}
				radius={4}
				className={classNames(styles.connectTarget, target.side === null && styles.whole)}
			/>
			{Sides.map((side) => {
				const { x, y } = toScreenPoint(viewport, nodeAnchor(node, side, 0.5));
				return <circle key={side} cx={x} cy={y} r={3} className={styles.anchor} />;
			})}
			{target.side !== null && <circle cx={at.x} cy={at.y} r={6} className={styles.landing} />}
		</g>
	);
}

function DropTarget({ page }: { page: Page }): ReactElement | null {
	const dropTarget = useCanvasUi((state) => state.dropTarget);
	const viewport = useViewport((state) => state.viewport);
	const node = dropTarget === null ? undefined : page.nodes[dropTarget];
	return node ? (
		<Box rect={outlineRect(viewport, node)} radius={2} className={styles.dropTarget} />
	) : null;
}

function Guides(): ReactElement | null {
	const guides = useCanvasUi((state) => state.guides);
	const viewport = useViewport((state) => state.viewport);
	if (guides.length === 0) return null;
	return (
		<g className={styles.guides}>
			{guides.map(({ axis, at, from, to }) => {
				const start = toScreenPoint(
					viewport,
					axis === 'x' ? { x: at, y: from } : { x: from, y: at },
				);
				const end = toScreenPoint(viewport, axis === 'x' ? { x: at, y: to } : { x: to, y: at });
				return (
					<line key={`${axis}${at} ${from}`} x1={start.x} y1={start.y} x2={end.x} y2={end.y} />
				);
			})}
		</g>
	);
}

function Marquee(): ReactElement | null {
	const marquee = useCanvasUi((state) => state.marquee);
	const viewport = useViewport((state) => state.viewport);
	return marquee ? <Box rect={toScreenRect(viewport, marquee)} className={styles.marquee} /> : null;
}

/** Everything drawn over the chart that is not part of it. Sizes here are in screen pixels. */
export function Overlay({ page, routes }: OverlayProps): ReactElement {
	return (
		// biome-ignore lint/a11y/noAriaHiddenOnFocusable: a group in a drawing cannot take focus
		<g className={styles.overlay} aria-hidden="true">
			<DropTarget page={page} />
			<Highlights page={page} routes={routes} />
			<Hovered page={page} routes={routes} />
			<Selected page={page} routes={routes} />
			<GroupOutline page={page} />
			<ConnectTargetView page={page} />
			<Guides />
			<ConnectionPoints page={page} />
			<SelectionHandles page={page} routes={routes} />
			<Marquee />
		</g>
	);
}
