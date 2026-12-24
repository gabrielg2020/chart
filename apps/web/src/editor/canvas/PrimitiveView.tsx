import { HaloWidth, type Primitive, type TextPrimitive } from '@chart/diagram';
import type { ReactElement } from 'react';

function TextView({ primitive }: { primitive: TextPrimitive }): ReactElement {
	const { halo, lines } = primitive;
	return (
		<text
			xmlSpace="preserve"
			textAnchor={primitive.anchor}
			fontSize={primitive.fontSize}
			fontWeight={primitive.fontWeight}
			fontStyle={primitive.italic ? 'italic' : undefined}
			fill={primitive.fill}
			opacity={primitive.opacity}
			{...(halo
				? {
						stroke: halo,
						strokeWidth: HaloWidth,
						strokeLinejoin: 'round',
						paintOrder: 'stroke',
					}
				: {})}
		>
			{lines.map((line, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: lines of text have no identity of their own
				<tspan key={index} x={line.x} y={line.y}>
					{line.text}
				</tspan>
			))}
		</text>
	);
}

function PrimitiveView({ primitive }: { primitive: Primitive }): ReactElement {
	switch (primitive.type) {
		case 'path': {
			const hasStroke = primitive.stroke !== 'none' && primitive.strokeWidth > 0;
			return (
				<path
					d={primitive.d}
					fill={primitive.fill}
					opacity={primitive.opacity}
					{...(hasStroke
						? {
								stroke: primitive.stroke,
								strokeWidth: primitive.strokeWidth,
								strokeDasharray: primitive.dash,
								strokeLinejoin: 'round',
							}
						: {})}
				/>
			);
		}
		case 'image':
			return (
				<image
					href={`/icons/${primitive.icon}`}
					x={primitive.x}
					y={primitive.y}
					width={primitive.width}
					height={primitive.height}
					opacity={primitive.opacity}
				/>
			);
		case 'text':
			return <TextView primitive={primitive} />;
	}
}

/** Draws the same primitives the exporter writes out as an SVG file. */
export function Scene({ primitives }: { primitives: readonly Primitive[] }): ReactElement {
	return (
		<>
			{primitives.map((primitive, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: primitives are only told apart by their order
				<PrimitiveView key={index} primitive={primitive} />
			))}
		</>
	);
}
