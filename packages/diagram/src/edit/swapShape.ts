import { getShape, type ShapeDefinition } from '@chart/catalogue';
import { nodeSizeForText } from '../geometry/textFit.ts';
import type { ChartNode, Id, Page } from '../model/schema.ts';

function startingText(shapeId: string): string {
	const shape = getShape(shapeId);
	return shape.kind === 'shape' ? shape.defaultText : shape.name;
}

/** Whether the size was chosen by somebody, or has to hold what is inside, and suits the new shape. */
function keepsSize(
	node: ChartNode,
	from: ShapeDefinition,
	to: ShapeDefinition,
	hasChildren: boolean,
): boolean {
	if (from.kind !== to.kind) return false;
	if (hasChildren) return true;
	return node.width !== from.defaultWidth || node.height !== from.defaultHeight;
}

function swapNode(node: ChartNode, shapeId: string, hasChildren: boolean): ChartNode {
	const from = getShape(node.shape);
	const to = getShape(shapeId);
	const untouched = node.text === startingText(node.shape);
	const next: ChartNode = {
		...node,
		shape: shapeId,
		// A name nobody chose would be wrong on the new shape, such as `Lambda` under Cloud Run.
		text: untouched && node.text !== '' ? startingText(shapeId) || node.text : node.text,
	};
	const size = keepsSize(node, from, to, hasChildren)
		? node
		: { width: to.defaultWidth, height: to.defaultHeight };
	const { width, height } = nodeSizeForText({ ...next, width: size.width, height: size.height });
	return {
		...next,
		x: node.x + (node.width - width) / 2,
		y: node.y + (node.height - height) / 2,
		width,
		height,
	};
}

/**
 * Turns shapes into another kind, keeping their text, style, details, centre and lines. One nobody
 * resized takes the usual size of the new shape, and any grows if its text would no longer fit.
 */
export function swapShape(page: Page, ids: Iterable<Id>, shapeId: string): Page {
	const nodes = { ...page.nodes };
	let changed = false;
	for (const id of ids) {
		const node = nodes[id];
		if (!node || node.locked || node.shape === shapeId) continue;
		const children = Object.values(nodes).filter((other) => other.parentId === id);
		nodes[id] = swapNode(node, shapeId, children.length > 0);
		changed = true;
		if (getShape(node.shape).kind !== 'container' || getShape(shapeId).kind === 'container')
			continue;
		for (const child of children) nodes[child.id] = { ...child, parentId: node.parentId };
	}
	return changed ? { ...page, nodes } : page;
}
