import { type ContainerShape, getShape, type ShapeDefinition } from '@chart/catalogue';
import type { ChartNode } from '../model/schema.ts';
import type { TextPrimitive } from '../render/types.ts';
import { LineHeight, measureText, type TextFont, textLines, wrapText } from '../text/measure.ts';
import { shapeTextRect } from './outline.ts';
import type { Rect } from './rect.ts';

/** Where a node's text goes and how it is set, before colour. */
export interface NodeTextLayout {
	/** The room given to the text. Longer text runs over its edges. */
	area: Rect;
	anchor: TextPrimitive['anchor'];
	verticalAlign: 'top' | 'middle' | 'bottom';
	font: TextFont;
	lines: string[];
	/** What the letters cover, or null for a node without text. */
	covers: Rect | null;
	/** Text under the picture instead of inside the outline. */
	isBelow: boolean;
}

const labelGap = 4;
/** Wide enough for the long names cloud resources tend to have, such as `orders-worker-dead-letters`. */
const smallestLabelWidth = 180;
/** Letters look centred when the middle of a small letter, not of the line, is in the middle. */
const opticalLift = 0.03;

export const ContainerHeaderSize = 34;
export const ContainerIconSize = 32;
const looseIconSize = 22;
const laneHeaderWidth = 112;

const anchors = { left: 'start', centre: 'middle', right: 'end' } as const;

export function isTextBelow(shape: ShapeDefinition): boolean {
	return shape.kind === 'icon' || (shape.kind === 'shape' && shape.geometry === 'person');
}

/** The band that carries the title of a lane. Null for other containers. */
export function laneHeader(shape: ContainerShape, rect: Rect): Rect | null {
	if (shape.frame === 'swimlane-horizontal') {
		return { ...rect, width: Math.min(laneHeaderWidth, rect.width * 0.4) };
	}
	if (shape.frame === 'swimlane-vertical') {
		return { ...rect, height: Math.min(ContainerHeaderSize, rect.height * 0.4) };
	}
	return null;
}

/** AWS icons fill the corner of their frame. The others stand clear of it. */
export function containerIconRect(shape: ContainerShape, rect: Rect): Rect | null {
	if (!shape.icon) return null;
	if (shape.provider === 'aws') {
		const size = Math.min(ContainerIconSize, rect.width, rect.height);
		return { x: rect.x, y: rect.y, width: size, height: size };
	}
	const size = Math.min(looseIconSize, rect.width / 2, rect.height / 2);
	const inset = Math.min((ContainerIconSize - looseIconSize) / 2 + 1, size / 2);
	return { x: rect.x + inset + 2, y: rect.y + inset, width: size, height: size };
}

function titleArea(shape: ContainerShape, rect: Rect): Rect {
	const header = laneHeader(shape, rect);
	if (header) {
		const pad = Math.min(8, header.width * 0.08);
		return { ...header, x: header.x + pad, width: header.width - pad * 2 };
	}
	const icon = containerIconRect(shape, rect);
	const left = icon ? icon.x + icon.width + 8 - rect.x : 12;
	return {
		x: rect.x + left,
		y: rect.y,
		width: Math.max(1, rect.width - left - 10),
		height: Math.min(ContainerIconSize, rect.height),
	};
}
export function defaultFontSize(shape: ShapeDefinition): number {
	if (isTextBelow(shape)) return 13;
	if (shape.kind !== 'shape') return 14;
	if (shape.geometry === 'text') return 16;
	return shape.geometry === 'table' ? 13 : 14;
}

function defaultAlignment(
	shape: ShapeDefinition,
): Pick<NodeTextLayout, 'anchor' | 'verticalAlign'> {
	if (shape.kind === 'container') {
		return { anchor: shape.frame === 'box' ? 'start' : 'middle', verticalAlign: 'middle' };
	}
	if (shape.kind === 'shape' && ['text', 'note', 'table'].includes(shape.geometry)) {
		return { anchor: 'start', verticalAlign: 'top' };
	}
	return { anchor: 'middle', verticalAlign: isTextBelow(shape) ? 'top' : 'middle' };
}

function computeLayout(node: ChartNode): NodeTextLayout {
	const shape = getShape(node.shape);
	const { style } = node;
	const isBelow = isTextBelow(shape);
	const defaults = defaultAlignment(shape);
	const font: TextFont = {
		fontSize: style.fontSize ?? defaultFontSize(shape),
		bold: style.bold ?? shape.kind === 'container',
		italic: style.italic ?? false,
	};
	const anchor = style.align ? anchors[style.align] : defaults.anchor;
	const area = textArea(node, shape, font);
	if (shape.kind === 'shape' && shape.geometry === 'table') {
		const lines = textLines(node.text);
		return { area, anchor, verticalAlign: 'top', font, lines, covers: area, isBelow };
	}
	const lines = node.text.trim() === '' ? [] : wrapText(node.text, area.width, font);
	const height = lines.length * font.fontSize * LineHeight;
	if (isBelow) {
		const width = Math.max(0, ...lines.map((line) => measureText(line, font)));
		const covers = { x: node.x + (node.width - width) / 2, y: area.y, width, height };
		const below = { ...area, height: Math.max(height, font.fontSize * LineHeight) };
		return {
			area: below,
			anchor,
			verticalAlign: 'top',
			font,
			lines,
			covers: lines.length > 0 ? covers : null,
			isBelow,
		};
	}
	const verticalAlign = style.verticalAlign ?? defaults.verticalAlign;
	return {
		area,
		anchor,
		verticalAlign,
		font,
		lines,
		covers: lines.length > 0 ? coveredRect(area, anchor, verticalAlign, lines, font) : null,
		isBelow,
	};
}

function textArea(node: ChartNode, shape: ShapeDefinition, font: TextFont): Rect {
	if (isTextBelow(shape)) {
		const width = Math.max(smallestLabelWidth, node.width * 2);
		return {
			x: node.x + (node.width - width) / 2,
			y: node.y + node.height + labelGap,
			width,
			height: 0,
		};
	}
	const area =
		shape.kind === 'shape'
			? shapeTextRect(shape.geometry, node)
			: titleArea(shape as ContainerShape, node);
	return { ...area, y: area.y - font.fontSize * opticalLift };
}

function coveredRect(
	area: Rect,
	anchor: TextPrimitive['anchor'],
	verticalAlign: NodeTextLayout['verticalAlign'],
	lines: string[],
	font: TextFont,
): Rect {
	const width = Math.max(...lines.map((line) => measureText(line, font)));
	const height = lines.length * font.fontSize * LineHeight;
	const across = { start: 0, middle: 0.5, end: 1 }[anchor];
	const down = { top: 0, middle: 0.5, bottom: 1 }[verticalAlign];
	return {
		x: area.x + (area.width - width) * across,
		y: area.y + (area.height - height) * down,
		width,
		height,
	};
}

const layouts = new WeakMap<ChartNode, NodeTextLayout>();

/** Nodes are never changed in place, so each one is laid out once. */
export function nodeTextLayout(node: ChartNode): NodeTextLayout {
	let layout = layouts.get(node);
	if (!layout) {
		layout = computeLayout(node);
		layouts.set(node, layout);
	}
	return layout;
}
