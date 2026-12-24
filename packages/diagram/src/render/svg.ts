import { round } from '../geometry/round.ts';
import { FontStack } from '../text/measure.ts';
import type { Primitive, TextPrimitive } from './types.ts';

/** Width of the canvas-coloured edge around text that sits on a line, both sides together. */
export const HaloWidth = 6;

/** Characters XML has no way to write, not even escaped. */
const forbiddenInXml = /(?![\t\n\r])\p{Cc}|[\p{Cs}\ufffe\uffff]/gu;

export function escapeXml(text: string): string {
	return text
		.replace(forbiddenInXml, '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}

export function svgElement(
	name: string,
	attributes: Record<string, string | number | undefined>,
	content = '',
): string {
	const written = Object.entries(attributes)
		.filter(([, value]) => value !== undefined)
		.map(([key, value]) => {
			const text = typeof value === 'number' ? String(round(value)) : escapeXml(value as string);
			return ` ${key}="${text}"`;
		})
		.join('');
	return content === '' ? `<${name}${written}/>` : `<${name}${written}>${content}</${name}>`;
}

function textElement(primitive: TextPrimitive): string {
	const { halo, lines } = primitive;
	const content = lines
		.map((line) => svgElement('tspan', { x: line.x, y: line.y }, escapeXml(line.text)))
		.join('');
	return svgElement(
		'text',
		{
			'xml:space': 'preserve',
			'text-anchor': primitive.anchor,
			'font-size': primitive.fontSize,
			'font-weight': primitive.fontWeight,
			'font-style': primitive.italic ? 'italic' : undefined,
			fill: primitive.fill,
			opacity: primitive.opacity,
			...(halo
				? {
						stroke: halo,
						'stroke-width': HaloWidth,
						'stroke-linejoin': 'round',
						'paint-order': 'stroke',
					}
				: {}),
		},
		content,
	);
}

export function primitiveToSvg(primitive: Primitive, iconHref: (icon: string) => string): string {
	switch (primitive.type) {
		case 'path': {
			const hasStroke = primitive.stroke !== 'none' && primitive.strokeWidth > 0;
			return svgElement('path', {
				d: primitive.d,
				fill: primitive.fill,
				stroke: hasStroke ? primitive.stroke : undefined,
				'stroke-width': hasStroke ? primitive.strokeWidth : undefined,
				'stroke-dasharray': hasStroke ? primitive.dash : undefined,
				'stroke-linejoin': hasStroke ? 'round' : undefined,
				opacity: primitive.opacity,
			});
		}
		case 'image':
			return svgElement('image', {
				href: iconHref(primitive.icon),
				x: primitive.x,
				y: primitive.y,
				width: primitive.width,
				height: primitive.height,
				opacity: primitive.opacity,
			});
		case 'text':
			return textElement(primitive);
	}
}

export function svgDocument(
	area: { x: number; y: number; width: number; height: number },
	label: string,
	content: string,
): string {
	return svgElement(
		'svg',
		{
			xmlns: 'http://www.w3.org/2000/svg',
			width: area.width,
			height: area.height,
			viewBox: [area.x, area.y, area.width, area.height].map(round).join(' '),
			'font-family': FontStack,
			'text-rendering': 'geometricPrecision',
			role: 'img',
			'aria-label': label,
		},
		content,
	);
}
