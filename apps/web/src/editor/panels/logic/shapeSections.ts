import type { Provider, ShapeDefinition } from '@chart/catalogue';

export type ShapeFilter = 'all' | 'aws' | 'gcp';

export const ProviderNames: Record<Provider, string> = {
	general: 'General',
	aws: 'AWS',
	gcp: 'Google Cloud',
	brand: 'Brands',
};

export interface ShapeCategory {
	/** Also what is remembered when it is opened or closed. */
	key: string;
	name: string;
	shapes: ShapeDefinition[];
}

export interface ShapeSection {
	provider: Provider;
	categories: ShapeCategory[];
}

/** Groups the catalogue by provider and category, keeping the order it lists them in. */
export function groupShapes(shapes: readonly ShapeDefinition[]): ShapeSection[] {
	const sections = new Map<Provider, Map<string, ShapeCategory>>();
	for (const provider of Object.keys(ProviderNames) as Provider[]) {
		sections.set(provider, new Map());
	}
	for (const shape of shapes) {
		const categories = sections.get(shape.provider);
		const key = `${shape.provider}/${shape.category}`;
		const category = categories?.get(key);
		if (category) category.shapes.push(shape);
		else categories?.set(key, { key, name: shape.category, shapes: [shape] });
	}
	return [...sections]
		.filter(([, categories]) => categories.size > 0)
		.map(([provider, categories]) => ({ provider, categories: [...categories.values()] }));
}

/** General shapes start open. The rest start as a list of categories, or they would go on forever. */
export function startsOpen(key: string): boolean {
	return !key.includes('/') || key.startsWith('general/');
}
