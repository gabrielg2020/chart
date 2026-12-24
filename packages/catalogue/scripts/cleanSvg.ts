import { type CustomPlugin, optimize } from 'svgo';

const allowedElements = new Set([
	'svg',
	'g',
	'defs',
	'style',
	'title',
	'desc',
	'path',
	'rect',
	'circle',
	'ellipse',
	'line',
	'polyline',
	'polygon',
	'use',
	'clipPath',
	'mask',
	'linearGradient',
	'radialGradient',
	'stop',
]);

/** The packs are downloads, so anything that could run or load something is dropped. */
const dropUnsafe: CustomPlugin = {
	name: 'dropUnsafe',
	fn: () => ({
		element: {
			enter: (node, parent) => {
				if (!allowedElements.has(node.name)) {
					parent.children = parent.children.filter((child) => child !== node);
					return;
				}
				for (const [name, value] of Object.entries(node.attributes)) {
					const isLink = name === 'href' || name.endsWith(':href');
					const loadsFile = /url\(\s*['"]?(?!#)/i.test(value);
					if (/^on/i.test(name) || (isLink && !value.startsWith('#')) || loadsFile) {
						delete node.attributes[name];
					}
				}
			},
		},
	}),
};

export class UnsafeSvgError extends Error {
	readonly code = 'unsafe_svg';
	constructor(name: string, found: string) {
		super(`${name} still holds ${found} after cleaning`);
		this.name = 'UnsafeSvgError';
	}
}

const unsafePatterns: Record<string, RegExp> = {
	'a style sheet': /<style/i,
	'a script': /<script|javascript:/i,
	'an event attribute': /\son[a-z]+\s*=/i,
	'embedded HTML': /<foreignObject/i,
	'an entity': /<!(?:ENTITY|DOCTYPE)/i,
	'a link to another file': /(?:href\s*=\s*["'](?!#))|url\(\s*['"]?(?!#)/i,
};

/** Fewer decimals are enough for a larger drawing area. */
function decimalsFor(size: number): number {
	return size <= 100 ? 3 : 2;
}

function viewBoxSize(source: string, name: string): { width: number; height: number } {
	const [, box] = source.match(/viewBox="([^"]+)"/) ?? [];
	const [x, y, width, height] = (box ?? '').split(/[\s,]+/).map(Number);
	if (x !== 0 || y !== 0 || !width || !height) {
		throw new Error(`${name} has no usable viewBox`);
	}
	return { width, height };
}

/** Optimises one icon and makes its ids unique, so several can share a page. */
export function cleanSvg(source: string, name: string): string {
	const { width, height } = viewBoxSize(source, name);
	const { data } = optimize(source, {
		multipass: true,
		floatPrecision: decimalsFor(width),
		plugins: [
			dropUnsafe,
			{
				name: 'preset-default',
				params: { overrides: { inlineStyles: { onlyMatchedOnce: false } } },
			},
			'convertStyleToAttrs',
			'removeTitle',
			'removeXlink',
			'removeDimensions',
			{ name: 'prefixIds', params: { prefix: name, delim: '-' } },
			{
				name: 'addAttributesToSVGElement',
				params: { attributes: [{ width: `${width}` }, { height: `${height}` }] },
			},
		],
	});
	for (const [found, pattern] of Object.entries(unsafePatterns)) {
		if (pattern.test(data)) {
			throw new UnsafeSvgError(name, found);
		}
	}
	return `${data}\n`;
}
