import { getShape } from '@chart/catalogue';
import { containerIconRect, laneHeader, nodeTextLayout } from '../geometry/nodeText.ts';
import type { ChartNode, Id, Page } from '../model/schema.ts';
import { type Box, boxOf, unionBox } from './box.ts';

/** What a line has to know about a node to keep clear of it. */
export interface Solid {
	id: Id;
	node: ChartNode;
	isContainer: boolean;
	rect: Box;
	/** The node with any text around it. */
	outer: Box;
	/** What a line must not cross. Empty for a container. */
	bodies: Box[];
	/** The icon and title of a container. */
	title: Box | null;
	/** The band across a lane that holds its title. */
	header: Box | null;
}

const solids = new WeakMap<ChartNode, Solid>();

/** Nodes are never changed in place, so each one is worked out once. */
export function solidOf(node: ChartNode): Solid {
	let solid = solids.get(node);
	if (!solid) {
		solid = buildSolid(node);
		solids.set(node, solid);
	}
	return solid;
}

function buildSolid(node: ChartNode): Solid {
	const rect = boxOf(node);
	const shape = getShape(node.shape);
	const { covers } = nodeTextLayout(node);
	const text = covers && covers.width > 0 ? boxOf(covers) : null;
	if (shape.kind === 'container') {
		const header = laneHeader(shape, node);
		const iconRect = containerIconRect(shape, node);
		const icon = iconRect && boxOf(iconRect);
		return {
			id: node.id,
			node,
			isContainer: true,
			rect,
			outer: rect,
			bodies: [],
			title: text && icon ? unionBox(text, icon) : (text ?? icon),
			header: header && boxOf(header),
		};
	}
	const isTextOutside =
		text !== null &&
		(text.left < rect.left - 1 ||
			text.right > rect.right + 1 ||
			text.top < rect.top - 1 ||
			text.bottom > rect.bottom + 1);
	if (isTextOutside && text.top > rect.top + node.height / 2) {
		text.top = Math.min(text.top, rect.bottom);
	}
	return {
		id: node.id,
		node,
		isContainer: false,
		rect,
		outer: isTextOutside ? unionBox(rect, text) : rect,
		bodies: isTextOutside ? [rect, text] : [rect],
		title: null,
		header: null,
	};
}

/** Every node on the page, in an order that does not depend on how the page was built. */
export function pageSolids(page: Page): Solid[] {
	return Object.values(page.nodes)
		.map(solidOf)
		.sort((a, b) => (a.id < b.id ? -1 : 1));
}
