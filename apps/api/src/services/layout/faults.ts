import { getShape } from '@chart/catalogue';
import {
	edgeTextLayout,
	type Id,
	inflateRect,
	nodeRect,
	nodeTextLayout,
	type Page,
	type Point,
	type Rect,
	rectsOverlap,
	routePage,
} from '@chart/diagram';

/** One straight stretch of a line. */
interface Step {
	line: Id;
	from: Point;
	to: Point;
	around: Rect;
}

/** What a text may touch without anybody minding. */
const tolerance = 2;

/**
 * How often, as drawn, a line crosses another, the text on a line lies on something else, or a line
 * runs over a shape or a text it has nothing to do with.
 */
export function countFaults(page: Page): number {
	const routes = routePage(page);
	const steps = [...routes].flatMap(([line, { points }]) =>
		points.slice(1).map((to, index): Step => {
			const from = points[index] as Point;
			const start = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y) };
			const size = { width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y) };
			return { line, from, to, around: { ...start, ...size } };
		}),
	);
	const texts = [...routes].flatMap(([line, route]) => {
		const edge = page.edges[line];
		const covers = edge ? edgeTextLayout(edge, route).covers : null;
		return covers ? [{ line, rect: inflateRect(covers, -tolerance) }] : [];
	});
	const obstacles = Object.values(page.nodes).flatMap((node) => {
		const { covers } = nodeTextLayout(node);
		const picture = getShape(node.shape).kind === 'container' ? [] : [nodeRect(node)];
		return [...picture, ...(covers ? [covers] : [])].map((rect) => ({
			id: node.id,
			rect: inflateRect(rect, -tolerance),
		}));
	});

	let faults = 0;
	for (const [index, step] of steps.entries()) {
		for (let other = index + 1; other < steps.length; other += 1) {
			if (areCrossing(step, steps[other] as Step)) faults += 1;
		}
		const { source, target } = page.edges[step.line] ?? {};
		const ends = [source, target].map((end) => (end?.type === 'node' ? end.nodeId : null));
		for (const { id, rect } of obstacles) {
			if (!ends.includes(id) && passesThrough(step, rect)) faults += 1;
		}
	}
	for (const [index, { line, rect }] of texts.entries()) {
		for (const other of texts.slice(index + 1)) if (rectsOverlap(rect, other.rect)) faults += 1;
		for (const obstacle of obstacles) if (rectsOverlap(rect, obstacle.rect)) faults += 1;
		const under = steps.filter((step) => step.line !== line && passesThrough(step, rect));
		faults += new Set(under.map((step) => step.line)).size;
	}
	return faults;
}

function side(a: Point, b: Point, c: Point): number {
	return Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
}

function areNear(a: Rect, b: Rect): boolean {
	return (
		a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height
	);
}

function areCrossing(a: Step, b: Step): boolean {
	return (
		a.line !== b.line &&
		areNear(a.around, b.around) &&
		side(a.from, a.to, b.from) * side(a.from, a.to, b.to) < 0 &&
		side(b.from, b.to, a.from) * side(b.from, b.to, a.to) < 0
	);
}

function passesThrough({ from, to, around }: Step, rect: Rect): boolean {
	if (!areNear(around, rect)) return false;
	let [start, end] = [0, 1];
	for (const [at, by, low, size] of [
		[from.x, to.x - from.x, rect.x, rect.width],
		[from.y, to.y - from.y, rect.y, rect.height],
	] as const) {
		if (by === 0) {
			if (at <= low || at >= low + size) return false;
			continue;
		}
		const [near, far] = [(low - at) / by, (low + size - at) / by];
		start = Math.max(start, Math.min(near, far));
		end = Math.min(end, Math.max(near, far));
	}
	return start < end;
}
