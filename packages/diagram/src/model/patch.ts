import type { ChartEdge, ChartNode, EdgePatch, NodePatch } from './schema.ts';

function mergeClearable<Value extends object>(current: Value, patch: object): Value {
	const merged = { ...current } as Record<string, unknown>;
	for (const [key, value] of Object.entries(patch)) {
		if (value === null) delete merged[key];
		else if (value !== undefined) merged[key] = value;
	}
	return merged as Value;
}

function withoutUndefined<Value extends object>(value: Value): Value {
	return Object.fromEntries(
		Object.entries(value).filter(([, field]) => field !== undefined),
	) as Value;
}

export function patchNode(node: ChartNode, patch: NodePatch): ChartNode {
	const { style, properties, ...fields } = patch;
	return {
		...node,
		...withoutUndefined(fields),
		style: style ? mergeClearable(node.style, style) : node.style,
		properties: properties ? mergeClearable(node.properties, properties) : node.properties,
	};
}

export function patchEdge(edge: ChartEdge, patch: EdgePatch): ChartEdge {
	const { style, ...fields } = patch;
	return {
		...edge,
		...withoutUndefined(fields),
		style: style ? mergeClearable(edge.style, style) : edge.style,
	};
}

export function isSame(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
	const keysOfA = Object.keys(a);
	if (keysOfA.length !== Object.keys(b).length) return false;
	return keysOfA.every(
		(key) => key in b && isSame(a[key as keyof typeof a], b[key as keyof typeof b]),
	);
}
