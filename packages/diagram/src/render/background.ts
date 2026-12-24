import { getShape } from '@chart/catalogue';
import { nodeRect } from '../geometry/bounds.ts';
import { rectContainsPoint } from '../geometry/rect.ts';
import type { ChartNode, Point } from '../model/schema.ts';
import { isHex, mixColours, Themes } from './colours.ts';
import { resolveNodeLook, tintOf } from './nodeLook.ts';
import type { Theme } from './types.ts';

/** What a container adds to the colour behind it, or null when it has no background. */
function layerOf(container: ChartNode, theme: Theme): { fill: string; opacity: number } | null {
	const shape = getShape(container.shape);
	if (shape.kind !== 'container') return null;
	const layer = tintOf(container, shape) ?? {
		fill: resolveNodeLook(container, theme).fill,
		opacity: 1,
	};
	if (!isHex(layer.fill)) return null;
	return { fill: layer.fill, opacity: layer.opacity * (container.style.opacity ?? 1) };
}

/** The colour of the page at a point, with the containers there. Takes them in drawing order. */
export function backgroundAt(containers: ChartNode[], point: Point, theme: Theme): string {
	return containers.reduce((colour, container) => {
		if (!rectContainsPoint(nodeRect(container), point)) return colour;
		const layer = layerOf(container, theme);
		return layer ? mixColours(colour, layer.fill, layer.opacity) : colour;
	}, Themes[theme].canvas);
}
