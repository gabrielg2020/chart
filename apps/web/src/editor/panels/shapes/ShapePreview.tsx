import type { ShapeDefinition } from '@chart/catalogue';
import { shapePreview, type Theme } from '@chart/diagram';
import { type ReactElement, useMemo } from 'react';
import { Scene } from '../../canvas/PrimitiveView.tsx';

export interface ShapePreviewProps {
	shape: ShapeDefinition;
	theme: Theme;
	size: number;
}

/** A small picture of a shape, to sit beside or above its name. */
export function ShapePreview({ shape, theme, size }: ShapePreviewProps): ReactElement {
	if (shape.kind === 'icon') {
		const icon = theme === 'dark' && shape.iconDark ? shape.iconDark : shape.icon;
		return (
			<img
				src={`/icons/${icon}`}
				alt=""
				width={size}
				height={size}
				loading="lazy"
				decoding="async"
				draggable={false}
			/>
		);
	}
	return <DrawnPreview shapeId={shape.id} theme={theme} size={size} />;
}

function DrawnPreview({
	shapeId,
	theme,
	size,
}: {
	shapeId: string;
	theme: Theme;
	size: number;
}): ReactElement {
	const { primitives, width, height } = useMemo(
		() => shapePreview(shapeId, theme),
		[shapeId, theme],
	);
	return (
		<svg width={size} height={size} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
			<Scene primitives={primitives} />
		</svg>
	);
}
