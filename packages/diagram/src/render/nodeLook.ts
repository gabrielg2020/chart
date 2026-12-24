import {
	type ContainerShape,
	getShape,
	type IconShape,
	type ShapeDefinition,
} from '@chart/catalogue';
import { round } from '../geometry/round.ts';
import type { ChartNode, NodeStyle, StrokeStyle } from '../model/schema.ts';
import {
	isHex,
	isNamed,
	mixColours,
	outlineFor,
	PaletteSwatches,
	readableText,
	readableTint,
	resolveColour,
	StickyNoteSwatch,
	type Swatch,
	Themes,
} from './colours.ts';
import type { Theme } from './types.ts';

export const DefaultStrokeWidth = 1.5;

/** How a node looks once its own choices and the defaults for its shape and theme are put together. */
export interface NodeLook extends Swatch {
	strokeWidth: number;
	strokeStyle: StrokeStyle;
	cornerRadius: number;
}

function defaultCornerRadius(shape: ShapeDefinition): number {
	if (shape.kind === 'container') {
		return shape.provider === 'aws' || shape.frame !== 'box' ? 0 : 6;
	}
	if (shape.kind === 'icon') return 6;
	switch (shape.geometry) {
		case 'rounded':
			return 12;
		case 'callout':
			return 8;
		case 'table':
			return 5;
		case 'rectangle':
		case 'predefined-process':
		case 'internal-storage':
			return 3;
		default:
			return 0;
	}
}

function defaultSwatch(shape: ShapeDefinition, theme: Theme): Swatch {
	if (shape.kind === 'container') return containerSwatch(shape, theme);
	const { fill, stroke, text } = PaletteSwatches.default[theme];
	if (shape.kind === 'icon') return { fill: 'none', stroke: 'none', text };
	if (shape.geometry === 'text') return { fill: 'none', stroke: 'none', text };
	return shape.geometry === 'note' ? StickyNoteSwatch[theme] : { fill, stroke, text };
}

export function containerSwatch(shape: ContainerShape, theme: Theme): Swatch {
	const { canvas } = Themes[theme];
	const accent = theme === 'dark' ? (shape.accentDark ?? shape.accent) : shape.accent;
	const tint = parseTint(shape);
	return {
		fill: tint ? mixColours(canvas, tint.fill, tint.opacity) : 'none',
		stroke: accent,
		text: accent,
	};
}

/** Splits `#7aa11618` into its colour and how strong it is. */
function parseTint({ tint }: ContainerShape): { fill: string; opacity: number } | null {
	if (tint === null) return null;
	const strength = tint.length > 7 ? Number.parseInt(tint.slice(7), 16) / 255 : 1;
	return { fill: tint.slice(0, 7), opacity: round(strength) };
}

/** The faint background of a container, unless the owner filled it with something else. */
export function tintOf(
	{ style }: ChartNode,
	shape: ContainerShape,
): { fill: string; opacity: number } | null {
	return style.fill === undefined || style.fill === 'default' ? parseTint(shape) : null;
}

/** An outline in the same family as a fill the owner picked. */
function strokeForFill(style: NodeStyle, theme: Theme, fallback: string): string {
	if (style.fill === undefined || style.fill === 'default') return fallback;
	if (isHex(style.fill)) return outlineFor(style.fill);
	return isNamed(style.fill) ? PaletteSwatches[style.fill][theme].stroke : fallback;
}

/** What the text of a node is painted on. */
function textBackground(shape: ShapeDefinition, fill: string, theme: Theme): string {
	const isInside =
		shape.kind !== 'icon' && !(shape.kind === 'shape' && shape.geometry === 'person');
	return isInside && isHex(fill) ? fill : Themes[theme].canvas;
}

function defaultTextColour(
	style: NodeStyle,
	shape: ShapeDefinition,
	look: Swatch,
	background: string,
	theme: Theme,
): string {
	if (background === Themes[theme].canvas) {
		return shape.kind === 'container'
			? readableTint(look.stroke === 'none' ? look.text : look.stroke, background)
			: PaletteSwatches.default[theme].text;
	}
	if (isNamed(style.fill) && style.fill !== 'default')
		return PaletteSwatches[style.fill][theme].text;
	if (style.fill !== undefined && isHex(style.fill)) return readableText(style.fill);
	return shape.kind === 'container' ? readableTint(look.text, background) : look.text;
}

export function resolveNodeLook(node: ChartNode, theme: Theme): NodeLook {
	const { style } = node;
	const shape = getShape(node.shape);
	const defaults = defaultSwatch(shape, theme);
	const fill = resolveColour(style.fill, 'fill', theme, defaults.fill);
	const hasOwnOutline =
		shape.kind === 'icon' || (shape.kind === 'shape' && shape.geometry === 'text');
	const stroke = resolveColour(
		style.stroke,
		'stroke',
		theme,
		hasOwnOutline ? defaults.stroke : strokeForFill(style, theme, defaults.stroke),
	);
	const background = textBackground(shape, fill, theme);
	const text = resolveColour(
		style.textColour,
		'text',
		theme,
		defaultTextColour(style, shape, { fill, stroke, text: defaults.text }, background, theme),
	);
	return {
		fill,
		stroke,
		text,
		strokeWidth: style.strokeWidth ?? DefaultStrokeWidth,
		strokeStyle: style.strokeStyle ?? (shape.kind === 'container' ? shape.strokeStyle : 'solid'),
		cornerRadius: style.cornerRadius ?? defaultCornerRadius(shape),
	};
}

export function iconFor(shape: IconShape | ContainerShape, theme: Theme): string | undefined {
	return theme === 'dark' ? (shape.iconDark ?? shape.icon) : shape.icon;
}
