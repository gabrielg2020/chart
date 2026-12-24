import { GeneralShapes } from './general.ts';
import generated from './generated/shapes.json' with { type: 'json' };
import { type ShapeSearchOptions, searchShapeList } from './search.ts';
import { fromStoredShape, type StoredShape } from './storedShape.ts';
import type { OutlineShape, ShapeDefinition } from './types.ts';

export type { ShapeSearchOptions } from './search.ts';
export * from './types.ts';

export const Shapes: ShapeDefinition[] = [
	...GeneralShapes,
	...(generated as unknown as StoredShape[]).map(fromStoredShape),
];

const shapesById = new Map(Shapes.map((shape) => [shape.id, shape]));

export function findShape(id: string): ShapeDefinition | undefined {
	return shapesById.get(id);
}

/** The shape to draw for an id, falling back to a plain box when the id is not in the catalogue. */
export function getShape(id: string): ShapeDefinition {
	return shapesById.get(id) ?? (shapesById.get('general.rectangle') as OutlineShape);
}

export function isContainerShape(id: string): boolean {
	return shapesById.get(id)?.kind === 'container';
}

export function searchShapes(query: string, options?: ShapeSearchOptions): ShapeDefinition[] {
	return searchShapeList(Shapes, query, options);
}
