import { getShape, isContainerShape } from '@chart/catalogue';
import {
	ancestorIds,
	type ChartNode,
	inflateRect,
	nodeOuterRect,
	type Page,
	type Rect,
	rectContainsRect,
	rectsOverlap,
} from '@chart/diagram';

const tolerance = 3;
const mostReported = 12;

/** Things a person would notice straight away, described so that an agent can put them right. */
export function checkPage(page: Page): string[] {
	const problems: string[] = [];
	const nodes = Object.values(page.nodes);
	const outer = new Map(nodes.map((node) => [node, nodeOuterRect(node)]));
	const isAncestor = (a: ChartNode, b: ChartNode): boolean =>
		ancestorIds(page, b.id).includes(a.id);

	for (const node of nodes) {
		if (node.parentId === null) continue;
		const parent = page.nodes[node.parentId];
		if (parent && !rectContainsRect(inflateRect(parent, tolerance), nodeOuterRect(node))) {
			problems.push(`"${node.id}" sticks out of its container "${parent.id}".`);
		}
	}
	for (const [index, a] of nodes.entries()) {
		const rectOfA = inflateRect(outer.get(a) as Rect, -tolerance);
		for (const b of nodes.slice(index + 1)) {
			if (!rectsOverlap(rectOfA, outer.get(b) as Rect)) continue;
			const containers = [a, b].filter((node) => isContainerShape(node.shape));
			if (containers.length === 0) {
				problems.push(`"${a.id}" and "${b.id}" overlap.`);
			} else if (containers.length === 2 && !isAncestor(a, b) && !isAncestor(b, a)) {
				problems.push(`The containers "${a.id}" and "${b.id}" overlap.`);
			} else if (containers.length === 1) {
				const container = containers[0] as ChartNode;
				const other = container === a ? b : a;
				if (!isAncestor(container, other)) {
					problems.push(
						`"${other.id}" covers "${container.id}" (${getShape(container.shape).name}) but is not inside it.`,
					);
				}
			}
		}
	}
	const extra = problems.length - mostReported;
	return extra > 0
		? [...problems.slice(0, mostReported), `And ${extra} more like these.`]
		: problems;
}
