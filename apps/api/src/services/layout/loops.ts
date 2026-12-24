import type { Item, Link } from './items.ts';

/** The lines that close a loop when they are followed from where the flow begins. */
export function backwardLinks(members: readonly Item[], links: readonly Link[]): Link[] {
	const outgoing = new Map<Item, Link[]>();
	const hasIncoming = new Set<Item>();
	for (const link of links) {
		hasIncoming.add(link.toMember);
		const others = outgoing.get(link.fromMember);
		if (others) others.push(link);
		else outgoing.set(link.fromMember, [link]);
	}
	const starts = members.filter((item) => !hasIncoming.has(item));
	const state = new Map<Item, 'open' | 'done'>();
	const backward: Link[] = [];
	for (const start of [...starts, ...members]) {
		if (state.has(start)) continue;
		state.set(start, 'open');
		const trail = [{ item: start, next: 0 }];
		while (trail.length > 0) {
			const step = trail.at(-1) as { item: Item; next: number };
			const link = outgoing.get(step.item)?.[step.next];
			step.next += 1;
			if (!link) {
				state.set(step.item, 'done');
				trail.pop();
			} else if (state.get(link.toMember) === 'open') {
				backward.push(link);
			} else if (!state.has(link.toMember)) {
				state.set(link.toMember, 'open');
				trail.push({ item: link.toMember, next: 0 });
			}
		}
	}
	return backward;
}

/** Leaves out every turned line that would not close a loop if it ran the right way. */
export function neededTurns(links: readonly Link[], turned: ReadonlySet<Link>): Set<Link> {
	const needed = new Set(turned);
	const outgoing = new Map<Item, Set<Item>>();
	const add = (from: Item, to: Item): void => {
		outgoing.set(from, (outgoing.get(from) ?? new Set()).add(to));
	};
	for (const link of links) {
		if (!turned.has(link)) add(link.fromMember, link.toMember);
	}
	const reaches = (from: Item, to: Item): boolean => {
		const visited = new Set([from]);
		for (const item of visited) {
			if (item === to) return true;
			for (const next of outgoing.get(item) ?? []) visited.add(next);
		}
		return false;
	};
	for (const link of turned) {
		if (reaches(link.toMember, link.fromMember)) continue;
		needed.delete(link);
		add(link.fromMember, link.toMember);
	}
	return needed;
}
