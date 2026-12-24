import { edgeDrawnRect, nodeDrawnRect, pageBounds } from '../geometry/bounds.ts';
import { inflateRect, type Rect, rectsOverlap } from '../geometry/rect.ts';
import { type ChartEdge, type ChartNode, LinkSchema, type Page } from '../model/schema.ts';
import { routePage } from '../routing/routePage.ts';
import type { RouteMap } from '../routing/types.ts';
import { backgroundAt } from './background.ts';
import { Themes } from './colours.ts';
import { edgeScene } from './edgeScene.ts';
import { nodeScene } from './nodeScene.ts';
import { paintOrder } from './paintOrder.ts';
import { escapeXml, primitiveToSvg, svgDocument, svgElement } from './svg.ts';
import type { Primitive, Theme } from './types.ts';

export interface RenderOptions {
	theme: Theme;
	background: 'solid' | 'transparent';
	/** Space around the chart, 24 unless given. Not used with `crop`. */
	padding?: number;
	/** Address to load a catalogue icon from. */
	iconHref: (icon: string) => string;
	/** `@font-face` rules to put in the file. */
	fontCss?: string;
	/** Draws only this part of the page, at its own size. */
	crop?: Rect;
	/** Saves working the lines out again when they are already known. */
	routes?: RouteMap;
}

const defaultPadding = 24;
/** A picture any thinner than this would be a hairline once it is shrunk to fit a screen. */
const longestShape = 200;
const emptyPage: Rect = { x: 0, y: 0, width: 240, height: 160 };

function wholePixels(rect: Rect): Rect {
	const x = Math.floor(rect.x);
	const y = Math.floor(rect.y);
	return {
		x,
		y,
		width: Math.max(1, Math.ceil(rect.x + rect.width) - x),
		height: Math.max(1, Math.ceil(rect.y + rect.height) - y),
	};
}

function pageArea(page: Page, routes: RouteMap, options: RenderOptions): Rect {
	if (options.crop) return wholePixels(options.crop);
	const bounds = pageBounds(page, routes);
	if (!bounds) return emptyPage;
	return wholePixels(notTooThin(inflateRect(bounds, options.padding ?? defaultPadding)));
}

function notTooThin(rect: Rect): Rect {
	const smallest = Math.max(rect.width, rect.height) / longestShape;
	const width = Math.max(rect.width, smallest);
	const height = Math.max(rect.height, smallest);
	return {
		x: rect.x - (width - rect.width) / 2,
		y: rect.y - (height - rect.height) / 2,
		width,
		height,
	};
}

/** The whole page as one SVG file. Everything the owner typed is escaped on the way in. */
export function renderPageToSvg(
	page: Page,
	options: RenderOptions,
): { svg: string; width: number; height: number } {
	const { theme, iconHref } = options;
	const routes = options.routes ?? routePage(page);
	const area = pageArea(page, routes, options);
	const { containers, edges, nodes } = paintOrder(page);

	const draw = (scene: Primitive[], link: string | null): string => {
		const content = scene.map((primitive) => primitiveToSvg(primitive, iconHref)).join('');
		if (content === '' || link === null || !LinkSchema.safeParse(link).success) return content;
		return svgElement('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, content);
	};
	const isVisible = (rect: Rect | null): boolean =>
		options.crop === undefined || (rect !== null && rectsOverlap(rect, area));
	const drawNode = (node: ChartNode): string =>
		isVisible(nodeDrawnRect(node)) ? draw(nodeScene(node, theme), node.link) : '';

	const lines: string[] = [];
	const labels: string[] = [];
	const drawEdge = (edge: ChartEdge): void => {
		const route = routes.get(edge.id);
		if (!route || !isVisible(edgeDrawnRect(edge, route))) return;
		const behind = backgroundAt(containers, route.labelPoint, theme);
		const scene = edgeScene(edge, route, theme, behind);
		lines.push(draw(scene.line, edge.link));
		labels.push(draw(scene.label, edge.link));
	};
	edges.forEach(drawEdge);

	const style = options.fontCss ? svgElement('style', {}, escapeXml(options.fontCss)) : '';
	const background =
		options.background === 'solid'
			? svgElement('rect', { ...area, fill: Themes[theme].canvas })
			: '';
	const content = [
		style,
		background,
		...containers.map(drawNode),
		...lines,
		...nodes.map(drawNode),
		...labels,
	].join('');
	return { svg: svgDocument(area, page.name, content), width: area.width, height: area.height };
}
