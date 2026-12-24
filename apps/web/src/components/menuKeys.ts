/** Where a key moves to in a menu, given the items that can be chosen. Null when it is not for that. */
export function nextMenuIndex(
	labels: readonly string[],
	current: number,
	key: string,
): number | null {
	const { length } = labels;
	if (length === 0) return null;
	switch (key) {
		case 'ArrowDown':
			return (current + 1) % length;
		case 'ArrowUp':
			return current <= 0 ? length - 1 : current - 1;
		case 'Home':
			return 0;
		case 'End':
			return length - 1;
	}
	if ([...key].length !== 1 || key === ' ') return null;
	const letter = key.toLocaleLowerCase();
	for (let step = 1; step <= length; step++) {
		const index = (current + step) % length;
		if (labels[index]?.toLocaleLowerCase().startsWith(letter)) return index;
	}
	return null;
}
