function readRange(range: string): [first: number, last: number] {
	const match = /^(\d+)(?:-(\d+))?$/.exec(range);
	if (!match) throw new TypeError(`SEEDS is a number or a range such as 200-400, not ${range}`);
	return [Number(match[1]), Number(match[2] ?? match[1])];
}

/** The seeds that are always run, from 1, or those in SEEDS: `SEEDS=200-400 npx vitest run`. */
export function seedsToRun(usualCount: number): number[] {
	const [first, last] = process.env.SEEDS ? readRange(process.env.SEEDS) : [1, usualCount];
	return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** Runs one check for every seed, and lists what went wrong as `seed 12: ...`. */
export async function problemsBySeed(
	usualCount: number,
	check: (seed: number) => string[] | Promise<string[]>,
): Promise<string[]> {
	const problems: string[] = [];
	for (const seed of seedsToRun(usualCount)) {
		const [first] = await check(seed);
		if (first !== undefined) problems.push(`seed ${seed}: ${first}`);
	}
	return problems;
}
