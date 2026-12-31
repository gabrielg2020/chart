import { type ChartEdge, type Endpoint, type Id, type Page, routePage } from '@chart/diagram';
import { countFaults } from './faults.ts';

type EndName = 'source' | 'target';

interface LineEnd {
	edge: ChartEdge;
	name: EndName;
	side: Exclude<Extract<Endpoint, { type: 'node' }>['side'], 'auto'>;
}

/** From here on, lines that leave one side of a shape, or arrive there, look tidier as one. */
const leastToJoin = 3;
const mostToTryAlone = 12;

/**
 * Lets lines meet a shape in one place where they would crowd one side of it otherwise: three or
 * more that split up or come together, or one that arrives beside another that leaves.
 */
export function joinEnds(page: Page, staysAsItIs: (edge: ChartEdge) => boolean): Page {
	const groups = groupsToJoin(page, staysAsItIs);
	if (groups.length === 0) return page;
	const before = countFaults(page);
	const all = groups.reduce(withShared, page);
	if (countFaults(all) <= before) return all;
	if (groups.length > mostToTryAlone) return page;
	return groups.reduce((joined, group) => {
		const next = withShared(joined, group);
		return countFaults(next) <= before ? next : joined;
	}, page);
}

function groupsToJoin(page: Page, staysAsItIs: (edge: ChartEdge) => boolean): LineEnd[][] {
	const places = new Map<string, LineEnd[]>();
	for (const [id, route] of routePage(page)) {
		const edge = page.edges[id] as ChartEdge;
		if (edge.routing !== 'orthogonal' || edge.waypoints.length > 0 || staysAsItIs(edge)) continue;
		for (const [name, side] of [
			['source', route.sourceSide],
			['target', route.targetSide],
		] as const) {
			const end = edge[name];
			if (end.type !== 'node' || side === null) continue;
			const key = `${end.nodeId} ${side}`;
			places.set(key, [...(places.get(key) ?? []), { edge, name, side }]);
		}
	}
	const used = new Set<Id>();
	return [...places.values()].map(withoutOddOnes).filter((group) => {
		const leaving = group.filter(({ name }) => name === 'source').length;
		const isOneWay = leaving === 0 || leaving === group.length;
		const isWorthIt = isOneWay ? group.length >= leastToJoin : group.length === 2;
		if (!isWorthIt || new Set(group.map(({ edge }) => lookOf(edge))).size > 1) return false;
		// Joined at both ends, lines would seem to link everything to everything.
		if (group.some(({ edge }) => used.has(edge.id))) return false;
		for (const { edge } of group) used.add(edge.id);
		return true;
	});
}

function lookOf({ style }: ChartEdge): string {
	return JSON.stringify([style.stroke, style.strokeStyle, style.strokeWidth, style.opacity]);
}

/** Leaves out lines drawn another way, when enough of the others are alike to join those. */
function withoutOddOnes(group: LineEnd[]): LineEnd[] {
	const alike = Map.groupBy(group, ({ edge }) => lookOf(edge));
	const most = [...alike.values()].sort((a, b) => b.length - a.length)[0] ?? [];
	return most.length >= leastToJoin ? most : group;
}

function withShared(page: Page, group: readonly LineEnd[]): Page {
	const edges = { ...page.edges };
	for (const { edge, name, side } of group) {
		const current = edges[edge.id] as ChartEdge;
		edges[edge.id] = { ...current, [name]: { ...current[name], side, offset: 0.5 } };
	}
	return { ...page, edges };
}
