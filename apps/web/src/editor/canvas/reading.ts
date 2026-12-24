import { isContainerShape } from '@chart/catalogue';
import type { ChartNode, Id, Page } from '@chart/diagram';

/** What a screen reader says for a shape: its text, then what kind of shape it is. */
export function describeElement(node: ChartNode, shapeName: string): string {
	const text = node.text.split('\n')[0]?.trim() ?? '';
	if (text === '') return shapeName;
	return text.toLowerCase() === shapeName.toLowerCase() ? text : `${text}, ${shapeName}`;
}

/** Splits shapes into rows, top to bottom, and reads each one from left to right. */
function inRows(nodes: ChartNode[]): ChartNode[] {
	const rows: { bottom: number; nodes: ChartNode[] }[] = [];
	for (const node of nodes.toSorted((a, b) => a.y - b.y || a.x - b.x)) {
		const row = rows.at(-1);
		// More than half of a shape level with the row makes it part of the row.
		if (row && node.y + node.height / 2 < row.bottom) row.nodes.push(node);
		else rows.push({ bottom: node.y + node.height, nodes: [node] });
	}
	return rows.flatMap((row) => row.nodes.toSorted((a, b) => a.x - b.x));
}

/** The order that Tab moves through shapes: as you would read them, with contents after a container. */
export function readingOrder(page: Page): Id[] {
	const byParent = Map.groupBy(Object.values(page.nodes), (node) => node.parentId);
	const read = (parentId: Id | null): Id[] =>
		inRows(byParent.get(parentId) ?? []).flatMap((node) => [
			node.id,
			...(isContainerShape(node.shape) || byParent.has(node.id) ? read(node.id) : []),
		]);
	return read(null);
}
