interface Joined<T> {
	fromMember: T;
	toMember: T;
}

/** The lines that close a loop when they are followed from where the flow begins. */
export function backwardLinks<T, L extends Joined<T>>(
	members: readonly T[],
	links: readonly L[],
): L[] {
	const outgoing = new Map<T, L[]>();
	const hasIncoming = new Set<T>();
	for (const link of links) {
		hasIncoming.add(link.toMember);
		const others = outgoing.get(link.fromMember);
		if (others) others.push(link);
		else outgoing.set(link.fromMember, [link]);
	}
	const starts = members.filter((item) => !hasIncoming.has(item));
	const state = new Map<T, 'open' | 'done'>();
	const backward: L[] = [];
	for (const start of [...starts, ...members]) {
		if (state.has(start)) continue;
		state.set(start, 'open');
		const trail = [{ item: start, next: 0 }];
		while (trail.length > 0) {
			const step = trail.at(-1) as { item: T; next: number };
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
export function neededTurns<T, L extends Joined<T>>(
	links: readonly L[],
	turned: ReadonlySet<L>,
): Set<L> {
	const needed = new Set(turned);
	const outgoing = new Map<T, Set<T>>();
	const add = (from: T, to: T): void => {
		outgoing.set(from, (outgoing.get(from) ?? new Set()).add(to));
	};
	for (const link of links) {
		if (!turned.has(link)) add(link.fromMember, link.toMember);
	}
	const reaches = (from: T, to: T): boolean => {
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
