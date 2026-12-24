import type { ShapeDefinition } from '@chart/catalogue';
import { ProviderNames } from './shapeSections.ts';

/**
 * What tells apart shapes that share a name, by shape id: who provides them, or the category when
 * even that is the same. Shapes with a name of their own are left out.
 */
export function describeNamesakes(shapes: readonly ShapeDefinition[]): ReadonlyMap<string, string> {
	const byName = new Map<string, ShapeDefinition[]>();
	for (const shape of shapes) {
		const name = shape.name.toLowerCase();
		byName.set(name, [...(byName.get(name) ?? []), shape]);
	}
	const descriptions = new Map<string, string>();
	for (const namesakes of byName.values()) {
		if (namesakes.length === 1) continue;
		for (const { id, provider, category } of namesakes) {
			const isOnlyOne = namesakes.filter((other) => other.provider === provider).length === 1;
			descriptions.set(id, isOnlyOne ? ProviderNames[provider] : category);
		}
	}
	return descriptions;
}
