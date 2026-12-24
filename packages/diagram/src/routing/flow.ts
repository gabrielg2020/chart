import type { Id } from '../model/schema.ts';
import type { Box } from './box.ts';
import type { Flow, LineEnds } from './ends.ts';
import type { Solid } from './solids.ts';

const inLineShare = 0.85;
/** Enough neighbours to see a pattern. More would only cost time around a busy shape. */
const mostNeighbours = 40;

/**
 * Notices how each part of a chart is laid out. Shapes joined to the same one and standing in a row
 * mean that it reads downwards, and in a column that it reads across. Their lines then all use the
 * same sides, the way a person would draw a tree.
 */
export function detectFlow(lines: readonly LineEnds[]): void {
	const neighbours = new Map<Id, Set<Solid>>();
	const join = (from: Solid, to: Solid): void => {
		const known = neighbours.get(from.id);
		if (!known) neighbours.set(from.id, new Set([to]));
		else if (known.size < mostNeighbours) known.add(to);
	};
	for (const [{ solid: a }, { solid: b }] of lines) {
		if (!a || !b || a === b) continue;
		join(a, b);
		join(b, a);
	}
	for (const [source, target] of lines) {
		const { solid: a } = source;
		const { solid: b } = target;
		if (!a || !b || a === b) continue;
		const lean =
			countMates(a, b, neighbours.get(a.id) as Set<Solid>) +
			countMates(b, a, neighbours.get(b.id) as Set<Solid>);
		const flow: Flow | null = lean > 0 ? 'across' : lean < 0 ? 'down' : null;
		source.flow = flow;
		target.flow = flow;
	}
}

/** Above zero when more of the hub's neighbours share a column with this one than share a row. */
function countMates(hub: Solid, member: Solid, neighbours: ReadonlySet<Solid>): number {
	const isRight = isAfter(member.rect, hub.rect, 'left', 'right');
	const isBelow = isAfter(member.rect, hub.rect, 'top', 'bottom');
	let lean = 0;
	for (const other of neighbours) {
		if (other === member) continue;
		if (
			isInLine(member.rect, other.rect, 'left', 'right') &&
			isRight !== null &&
			isRight === isAfter(other.rect, hub.rect, 'left', 'right')
		) {
			lean++;
		}
		if (
			isInLine(member.rect, other.rect, 'top', 'bottom') &&
			isBelow !== null &&
			isBelow === isAfter(other.rect, hub.rect, 'top', 'bottom')
		) {
			lean--;
		}
	}
	return lean;
}

/**
 * Whether two shapes stand in a line: the smaller one lies almost wholly within the reach of the
 * other. A shape that is dragged past another is then in line once, not at each edge in turn.
 */
function isInLine(a: Box, b: Box, near: keyof Box, far: keyof Box): boolean {
	const shared = Math.min(a[far], b[far]) - Math.max(a[near], b[near]);
	return shared >= Math.min(a[far] - a[near], b[far] - b[near]) * inLineShare;
}

/** Whether one box is wholly after the other along an axis, wholly before it, or neither. */
function isAfter(box: Box, hub: Box, near: keyof Box, far: keyof Box): boolean | null {
	if (box[near] >= hub[far]) return true;
	return box[far] <= hub[near] ? false : null;
}
