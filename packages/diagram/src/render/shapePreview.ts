import { type ContainerShape, getShape, type OutlineShape } from '@chart/catalogue';
import { rectanglePath } from '../geometry/outline.ts';
import type { Rect } from '../geometry/rect.ts';
import { createNode } from '../model/create.ts';
import { PaletteSwatches } from './colours.ts';
import { iconFor, resolveNodeLook } from './nodeLook.ts';
import { nodeScene } from './nodeScene.ts';
import type { PathPrimitive, Primitive, Theme } from './types.ts';

const size = 48;
const margin = 3;
/** Tall shapes stop short of the full height, so they do not look bigger than wide ones. */
const tallest = 0.88;

function fitted(width: number, height: number): Rect {
	const room = size - margin * 2;
	const scale = Math.min(room / width, (room * tallest) / height);
	const fittedWidth = width * scale;
	const fittedHeight = Math.max(room * 0.45, height * scale);
	return {
		x: (size - fittedWidth) / 2,
		y: (size - fittedHeight) / 2,
		width: fittedWidth,
		height: fittedHeight,
	};
}

/** A small drawing of a shape for the shape panel, with lines as thick as the icons beside it. */
export function shapePreview(
	shapeId: string,
	theme: Theme,
): { primitives: Primitive[]; width: number; height: number } {
	const shape = getShape(shapeId);
	return { primitives: previewScene(shapeId, shape.kind, theme), width: size, height: size };
}

function previewScene(
	shapeId: string,
	kind: 'shape' | 'icon' | 'container',
	theme: Theme,
): Primitive[] {
	const shape = getShape(shapeId);
	if (shape.kind === 'icon') {
		const icon = iconFor(shape, theme) as string;
		return [
			{
				type: 'image',
				icon,
				x: margin,
				y: margin,
				width: size - margin * 2,
				height: size - margin * 2,
			},
		];
	}
	if (kind === 'container') return containerPreview(shape as ContainerShape, theme);
	const { geometry, defaultWidth, defaultHeight } = shape as OutlineShape;
	if (geometry === 'text') return letterPreview(theme);
	if (geometry === 'table') return tablePreview(shapeId, theme);
	const rect = fitted(defaultWidth, defaultHeight);
	const cornerRadius = geometry === 'rounded' || geometry === 'callout' ? 7 : 1;
	return nodeScene(
		createNode({ shape: shapeId, ...rect, text: '', style: { cornerRadius } }),
		theme,
	);
}

function letterPreview(theme: Theme): Primitive[] {
	return [
		{
			type: 'text',
			lines: [{ text: 'T', x: size / 2, y: size / 2 + 11 }],
			anchor: 'middle',
			fontSize: 32,
			fontWeight: 400,
			italic: false,
			fill: PaletteSwatches.default[theme].stroke,
		},
	];
}

function tablePreview(shapeId: string, theme: Theme): Primitive[] {
	const rect = fitted(100, 84);
	const node = createNode({ shape: shapeId, ...rect, text: '', style: { cornerRadius: 3 } });
	const { stroke } = resolveNodeLook(node, theme);
	const header = { ...rect, height: 11 };
	const [body] = nodeScene({ ...node, text: ' \n ' }, theme);
	const row = (index: number): string => {
		const y = rect.y + 11 + ((rect.height - 11) / 3) * (index + 0.5);
		return `M${rect.x + 6} ${y}h10M${rect.x + 21} ${y}h15`;
	};
	const line = (d: string, opacity?: number): PathPrimitive => ({
		type: 'path',
		d,
		fill: 'none',
		stroke,
		strokeWidth: 1.5,
		...(opacity === undefined ? {} : { opacity }),
	});
	return [
		...(body ? [body] : []),
		{
			type: 'path',
			d: rectanglePath(header, 3),
			fill: stroke,
			stroke: 'none',
			strokeWidth: 0,
			opacity: 0.2,
		},
		line([0, 1, 2].map(row).join(''), 0.6),
		line(`M${rect.x} ${rect.y + 11}h${rect.width}`),
		line(rectanglePath(rect, 3)),
	];
}

function containerPreview(shape: ContainerShape, theme: Theme): Primitive[] {
	const isTall = shape.frame === 'swimlane-vertical';
	const isWide = shape.frame === 'swimlane-horizontal';
	const rect = fitted(isTall ? 60 : 100, isTall ? 100 : isWide ? 56 : 80);
	const node = createNode({
		shape: shape.id,
		...rect,
		text: '',
		style: { cornerRadius: shape.provider === 'aws' || isTall || isWide ? 0 : 3 },
	});
	return nodeScene(node, theme).map((primitive) =>
		primitive.type === 'image' ? { ...primitive, width: 16, height: 16 } : primitive,
	);
}
