/** What several selected things have in common, or that they differ. */
export type SharedValue<Value> = { mixed: false; value: Value } | { mixed: true };

export function sharedValue<Item, Value>(
	items: readonly Item[],
	read: (item: Item) => Value,
): SharedValue<Value | undefined> {
	const [first, ...others] = items;
	if (first === undefined) return { mixed: false, value: undefined };
	const value = read(first);
	return others.every((other) => Object.is(read(other), value))
		? { mixed: false, value }
		: { mixed: true };
}
