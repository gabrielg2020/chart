import {
	type ContainerShape,
	getShape,
	type IconShape,
	type OutlineShape,
	type ShapeDefinition,
} from '@chart/catalogue';
import { nodeRect } from '../geometry/bounds.ts';
import { containerIconRect, laneHeader, nodeTextLayout } from '../geometry/nodeText.ts';
import {
	leftRoundedPath,
	outlineInset,
	rectanglePath,
	shapeOutline,
	topRoundedPath,
} from '../geometry/outline.ts';
import { inflateRect, type Rect } from '../geometry/rect.ts';
import { round } from '../geometry/round.ts';
import { layoutTable } from '../geometry/table.ts';
import type { ChartNode, StrokeStyle } from '../model/schema.ts';
import { Baseline, LineHeight } from '../text/measure.ts';
import { isHex, mixColours, outlineFor, Themes } from './colours.ts';
import { containerSwatch, iconFor, type NodeLook, resolveNodeLook, tintOf } from './nodeLook.ts';
import { tableScene } from './tableScene.ts';
import type { PathPrimitive, Primitive, TextArea, TextPrimitive, Theme } from './types.ts';

export function dashPattern(style: StrokeStyle, strokeWidth: number): string | undefined {
	const unit = Math.max(1, strokeWidth);
	if (style === 'dashed') return `${round(unit * 2 + 3)} ${round(unit + 2.5)}`;
	if (style === 'dotted') return `${round(unit)} ${round(unit + 1.5)}`;
	return undefined;
}

function strokeOf(look: NodeLook): Pick<PathPrimitive, 'stroke' | 'strokeWidth' | 'dash'> {
	if (look.strokeWidth === 0 || look.stroke === 'none') return { stroke: 'none', strokeWidth: 0 };
	const dash = dashPattern(look.strokeStyle, look.strokeWidth);
	return { stroke: look.stroke, strokeWidth: look.strokeWidth, ...(dash ? { dash } : {}) };
}

function textScene(node: ChartNode, fill: string): TextPrimitive[] {
	const { area, anchor, font, lines, covers, isBelow } = nodeTextLayout(node);
	if (!covers || fill === 'none') return [];
	const across = isBelow ? covers : area;
	const x = { start: across.x, middle: across.x + across.width / 2, end: across.x + across.width }[
		anchor
	];
	return [
		{
			type: 'text',
			lines: lines.map((text, index) => ({
				text,
				x: round(x),
				y: round(covers.y + (index * LineHeight + Baseline) * font.fontSize),
			})),
			anchor,
			fontSize: font.fontSize,
			fontWeight: font.bold ? 600 : 400,
			italic: font.italic,
			fill,
		},
	];
}

function outlineScene(node: ChartNode, shape: OutlineShape, look: NodeLook): Primitive[] {
	const { outline, behind, details } = shapeOutline(
		shape.geometry,
		nodeRect(node),
		look.cornerRadius,
	);
	const stroke = strokeOf(look);
	const isPlainText = look.fill === 'none' && stroke.stroke === 'none';
	if (isPlainText) return textScene(node, look.text);
	const closed = [...behind, outline].map(
		(d): PathPrimitive => ({ type: 'path', d, fill: look.fill, ...stroke }),
	);
	const open =
		stroke.stroke === 'none'
			? []
			: details.map((d): PathPrimitive => ({ type: 'path', d, fill: 'none', ...stroke }));
	const fold = shape.geometry === 'note' ? foldScene(node, look) : [];
	return [...closed, ...fold, ...open, ...textScene(node, look.text)];
}

/** The turned-up corner of a sticky note, a little darker than the paper. */
function foldScene(node: ChartNode, look: NodeLook): PathPrimitive[] {
	if (!isHex(look.fill)) return [];
	const right = node.x + node.width;
	const bottom = node.y + node.height;
	const inset = outlineInset('note', node);
	return [
		{
			type: 'path',
			d: `M${round(right)} ${round(bottom - inset)}H${round(right - inset)}V${round(bottom)}Z`,
			fill: mixColours(look.fill, isHex(look.stroke) ? look.stroke : outlineFor(look.fill), 0.4),
			stroke: 'none',
			strokeWidth: 0,
		},
	];
}

function tableNodeScene(node: ChartNode, look: NodeLook, theme: Theme): Primitive[] {
	const { font, anchor } = nodeTextLayout(node);
	const { canvas, ink, inkSoft } = Themes[theme];
	const rect = nodeRect(node);
	const table = layoutTable(node, font);
	const isDefaultFill = look.fill === canvas;
	const ownText = node.style.textColour !== undefined && node.style.textColour !== 'default';
	return tableScene(
		table,
		{
			whole: rectanglePath(rect, look.cornerRadius),
			header: topRoundedPath(table.header, look.cornerRadius),
		},
		font,
		{
			body: look.fill === 'none' ? 'none' : canvas,
			header: isDefaultFill
				? mixColours(canvas, look.stroke === 'none' ? ink : look.stroke, 0.1)
				: look.fill,
			headerText: look.text,
			text: ownText ? look.text : ink,
			softText: ownText ? look.text : inkSoft,
			...strokeOf(look),
		},
		anchor,
	);
}

/** Share of the shape left around an icon that has a card behind it. */
const cardMargin = 0.14;

function iconScene(node: ChartNode, shape: IconShape, look: NodeLook, theme: Theme): Primitive[] {
	const rect = nodeRect(node);
	const stroke = strokeOf(look);
	const hasCard = look.fill !== 'none' || stroke.stroke !== 'none';
	const card: PathPrimitive = {
		type: 'path',
		d: rectanglePath(rect, look.cornerRadius),
		fill: look.fill,
		...stroke,
	};
	// Many icons are solid tiles, which would hide a card of their own size.
	const inset = hasCard ? round(Math.min(rect.width, rect.height) * cardMargin) : 0;
	return [
		...(hasCard ? [card] : []),
		{ type: 'image', icon: iconFor(shape, theme) as string, ...inflateRect(rect, -inset) },
		...textScene(node, look.text),
	];
}

function containerScene(
	node: ChartNode,
	shape: ContainerShape,
	look: NodeLook,
	theme: Theme,
): Primitive[] {
	const rect = nodeRect(node);
	const stroke = strokeOf(look);
	const scene: Primitive[] = [];
	const header = laneHeader(shape, rect);
	const frame = rectanglePath(rect, look.cornerRadius);
	const background = tintOf(node, shape) ?? { fill: look.fill };
	if (background.fill !== 'none') {
		scene.push({ type: 'path', d: frame, ...background, stroke: 'none', strokeWidth: 0 });
	}
	if (header) {
		const base = isHex(look.fill) ? look.fill : Themes[theme].canvas;
		const band = mixColours(base, bandColour(look, shape, theme), 0.12);
		scene.push({
			type: 'path',
			d: bandPath(shape, header, look.cornerRadius),
			fill: band,
			stroke: 'none',
			strokeWidth: 0,
		});
		if (stroke.stroke !== 'none') {
			scene.push({ type: 'path', d: bandEdge(shape, header), fill: 'none', ...stroke });
		}
	}
	if (stroke.stroke !== 'none') scene.push({ type: 'path', d: frame, fill: 'none', ...stroke });
	const icon = iconFor(shape, theme);
	const iconRect = containerIconRect(shape, rect);
	if (icon && iconRect) scene.push({ type: 'image', icon, ...iconRect });
	return [...scene, ...textScene(node, look.text)];
}

function bandColour(look: NodeLook, shape: ContainerShape, theme: Theme): string {
	return isHex(look.stroke) ? look.stroke : containerSwatch(shape, theme).stroke;
}

function bandPath(shape: ContainerShape, header: Rect, radius: number): string {
	return shape.frame === 'swimlane-vertical'
		? topRoundedPath(header, radius)
		: leftRoundedPath(header, radius);
}

function bandEdge(shape: ContainerShape, header: Rect): string {
	return shape.frame === 'swimlane-vertical'
		? `M${round(header.x)} ${round(header.y + header.height)}H${round(header.x + header.width)}`
		: `M${round(header.x + header.width)} ${round(header.y)}V${round(header.y + header.height)}`;
}

export function nodeScene(node: ChartNode, theme: Theme): Primitive[] {
	const shape = getShape(node.shape);
	const look = resolveNodeLook(node, theme);
	const scene = shapeScene(node, shape, look, theme);
	return withOpacity(scene, node.style.opacity);
}

function shapeScene(
	node: ChartNode,
	shape: ShapeDefinition,
	look: NodeLook,
	theme: Theme,
): Primitive[] {
	if (shape.kind === 'icon') return iconScene(node, shape, look, theme);
	if (shape.kind === 'container') return containerScene(node, shape, look, theme);
	if (shape.geometry === 'table') return tableNodeScene(node, look, theme);
	return outlineScene(node, shape, look);
}

export function withOpacity<Item extends Primitive>(scene: Item[], opacity = 1): Item[] {
	if (opacity >= 1) return scene;
	return scene.map((primitive) => ({
		...primitive,
		opacity: round((primitive.opacity ?? 1) * opacity),
	}));
}

/** Where to put the text box while the text of a node is being edited. */
export function nodeTextArea(node: ChartNode, theme: Theme): TextArea {
	const { area, anchor, verticalAlign, font } = nodeTextLayout(node);
	return {
		...area,
		anchor,
		verticalAlign,
		fontSize: font.fontSize,
		fontWeight: font.bold ? 600 : 400,
		italic: font.italic,
		fill: resolveNodeLook(node, theme).text,
	};
}
