import { getShape } from '@chart/catalogue';
import {
	backgroundAt,
	type ChartEdge,
	type ChartNode,
	type EdgeRoute,
	edgeDrawnRect,
	edgeScene,
	nodeDrawnRect,
	nodeScene,
	type Page,
	type Rect,
	type RouteMap,
	rectsOverlap,
	type Theme,
} from '@chart/diagram';
import { memo, type ReactElement } from 'react';
import { Scene } from './PrimitiveView.tsx';
import { describeElement } from './reading.ts';
import { paintOrderOf } from './sceneCache.ts';
import { sceneWhileTyping } from './textFit.ts';

interface NodeViewProps {
	node: ChartNode;
	theme: Theme;
	/** Its text is in the text box instead. */
	isEditing: boolean;
}

const NodeView = memo(function NodeView({ node, theme, isEditing }: NodeViewProps): ReactElement {
	const primitives = isEditing ? sceneWhileTyping(node, theme) : nodeScene(node, theme);
	return (
		// biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: a group in a drawing is not interactive
		<g
			data-node-id={node.id}
			role="img"
			aria-label={describeElement(node, getShape(node.shape).name)}
		>
			<Scene primitives={primitives} />
		</g>
	);
});

interface EdgeViewProps {
	edge: ChartEdge;
	route: EdgeRoute;
	theme: Theme;
}

const EdgeLine = memo(function EdgeLine({ edge, route, theme }: EdgeViewProps): ReactElement {
	return (
		<g data-edge-id={edge.id}>
			<Scene primitives={edgeScene(edge, route, theme).line} />
		</g>
	);
});

interface EdgeTextProps extends EdgeViewProps {
	/** The colour the text sits on, which a tinted container changes. */
	background: string;
}

const EdgeText = memo(function EdgeText({
	edge,
	route,
	theme,
	background,
}: EdgeTextProps): ReactElement {
	return (
		<g data-edge-text={edge.id}>
			<Scene primitives={edgeScene(edge, route, theme, background).label} />
		</g>
	);
});

export interface DrawingProps {
	page: Page;
	routes: RouteMap;
	theme: Theme;
	/** Only what reaches into this area is drawn. Everything is when it is null. */
	area: Rect | null;
	editingId: string | null;
}

/** The chart itself. Each element is drawn again only when it, or the route of a line, changes. */
export const Drawing = memo(function Drawing({
	page,
	routes,
	theme,
	area,
	editingId,
}: DrawingProps): ReactElement {
	const { containers, edges, nodes } = paintOrderOf(page);
	const isNear = (rect: Rect | null): boolean =>
		area === null || (rect !== null && rectsOverlap(rect, area));
	const drawNode = (node: ChartNode): ReactElement | null =>
		isNear(nodeDrawnRect(node)) ? (
			<NodeView key={node.id} node={node} theme={theme} isEditing={node.id === editingId} />
		) : null;
	const lines = edges.flatMap((edge) => {
		const route = routes.get(edge.id);
		return route && isNear(drawnRectOf(edge, route)) ? { edge, route } : [];
	});
	return (
		<>
			<g>{containers.map(drawNode)}</g>
			<g fill="none">
				{lines.map(({ edge, route }) => (
					<EdgeLine key={edge.id} edge={edge} route={route} theme={theme} />
				))}
			</g>
			<g>{nodes.map(drawNode)}</g>
			<g>
				{lines
					.filter(({ edge }) => edge.text !== '' && edge.id !== editingId)
					.map(({ edge, route }) => (
						<EdgeText
							key={edge.id}
							edge={edge}
							route={route}
							theme={theme}
							background={backgroundAt(containers, route.labelPoint, theme)}
						/>
					))}
			</g>
		</>
	);
});

const drawnRects = new WeakMap<EdgeRoute, { edge: ChartEdge; rect: Rect | null }>();

/** Reading the extent of a line out of its path is slow enough to be worth doing once. */
function drawnRectOf(edge: ChartEdge, route: EdgeRoute): Rect | null {
	const known = drawnRects.get(route);
	if (known?.edge === edge) return known.rect;
	const rect = edgeDrawnRect(edge, route);
	drawnRects.set(route, { edge, rect });
	return rect;
}
