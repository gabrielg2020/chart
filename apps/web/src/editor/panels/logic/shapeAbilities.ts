import { type GeometryName, getShape } from '@chart/catalogue';
import { type ChartNode, isTextBelow } from '@chart/diagram';

/** Shapes whose corners the renderer rounds by the radius it is given. */
const corneredGeometries = new Set<GeometryName>([
	'rectangle',
	'rounded',
	'callout',
	'table',
	'predefined-process',
	'internal-storage',
	'text',
]);

export function acceptsCorners(node: ChartNode): boolean {
	const shape = getShape(node.shape);
	// An icon only has corners once it has been given a card behind it.
	if (shape.kind === 'icon') return Boolean(node.style.fill ?? node.style.stroke);
	return shape.kind === 'container' || corneredGeometries.has(shape.geometry);
}

export function acceptsVerticalAlignment(node: ChartNode): boolean {
	const shape = getShape(node.shape);
	// A title stays in its bar along the top. Only the bar beside a row leaves it room to move.
	if (shape.kind === 'container') return shape.frame === 'swimlane-horizontal';
	return !isTextBelow(shape) && !(shape.kind === 'shape' && shape.geometry === 'table');
}
