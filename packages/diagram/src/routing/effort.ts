/**
 * How much work goes into each line of a page. It is counted in steps and never in time, so that
 * every machine draws the same lines, and it depends on nothing but the number of lines.
 */
export interface Effort {
	/** Shapes near a line, above which it does not look for a way round them. */
	shapes: number;
	/** Grid lines each way to look for a way round on. */
	gridLines: number;
	/** Steps of one search for a way round. */
	steps: number;
	/** Share of the usual steps after which a search heads for its goal more directly. */
	patience: number;
	/** Lines beside each one in a large group that it is kept apart from. */
	neighbours: number;
	/** Times that two lines in one group are pushed apart. */
	pushes: number;
	/** Things near a line, above which its text does not look for a clear place. */
	obstacles: number;
}

const bands: readonly { above: number; effort: Effort }[] = [
	{
		above: 2_000,
		effort: {
			shapes: 800,
			gridLines: 50,
			steps: 600,
			patience: 0.15,
			neighbours: 25,
			pushes: 20_000,
			obstacles: 300,
		},
	},
	{
		above: 1_000,
		effort: {
			shapes: 2_000,
			gridLines: 60,
			steps: 800,
			patience: 0.2,
			neighbours: 30,
			pushes: 40_000,
			obstacles: 500,
		},
	},
	{
		above: 500,
		effort: {
			shapes: Number.POSITIVE_INFINITY,
			gridLines: 120,
			steps: 4_000,
			patience: 0.5,
			neighbours: 120,
			pushes: 400_000,
			obstacles: 2_000,
		},
	},
];

const usual: Effort = {
	shapes: Number.POSITIVE_INFINITY,
	gridLines: Number.POSITIVE_INFINITY,
	steps: Number.POSITIVE_INFINITY,
	patience: 1,
	neighbours: 250,
	pushes: Number.POSITIVE_INFINITY,
	obstacles: Number.POSITIVE_INFINITY,
};

/** The same object for every number of lines in a band. */
export function effortFor(lineCount: number): Effort {
	return bands.find(({ above }) => lineCount > above)?.effort ?? usual;
}

/** Adds up the steps taken, so that tests can hold routing to a limit without a clock. */
export const workDone = { steps: 0 };
