import { findShape, type ShapeDefinition, Shapes } from '@chart/catalogue';

export interface PickerGroup {
	title: string;
	shapes: ShapeDefinition[];
}

const recentLimit = 6;
const similarLimit = 12;

/**
 * What to offer before anything is typed: what was used lately, then the shapes that sit beside
 * the one a line came from.
 */
export function pickerSuggestions(
	recentIds: readonly string[],
	fromShapeId: string | undefined,
): PickerGroup[] {
	const recent = recentIds.flatMap((id) => findShape(id) ?? []).slice(0, recentLimit);
	const from = findShape(fromShapeId ?? 'general.rectangle') ?? Shapes[0];
	const similar = Shapes.filter(
		(shape) =>
			shape.provider === from?.provider &&
			shape.category === from.category &&
			!recent.includes(shape),
	).slice(0, similarLimit);
	return [
		{ title: 'Recently used', shapes: recent },
		{ title: from?.category ?? '', shapes: similar },
	].filter((group) => group.shapes.length > 0);
}
