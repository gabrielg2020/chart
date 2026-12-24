import type { ContainerShape, IconShape, Provider, ShapeDefinition } from './types.ts';

type Stored<Shape> = Omit<Shape, 'provider' | 'defaultWidth' | 'defaultHeight'> & {
	/** One number for a square, to keep the generated list small enough to send to a browser. */
	size: number | [width: number, height: number];
};
export type StoredShape = Stored<IconShape> | Stored<ContainerShape>;

export function toStoredShape(shape: IconShape | ContainerShape): StoredShape {
	const { provider: _, defaultWidth, defaultHeight, ...rest } = shape;
	const size = defaultWidth === defaultHeight ? defaultWidth : [defaultWidth, defaultHeight];
	return { ...rest, size } as StoredShape;
}

export function fromStoredShape(stored: StoredShape): ShapeDefinition {
	const { size, ...rest } = stored;
	const [defaultWidth, defaultHeight] = typeof size === 'number' ? [size, size] : size;
	const provider = stored.id.slice(0, stored.id.indexOf('.')) as Provider;
	return { ...rest, provider, defaultWidth, defaultHeight };
}
