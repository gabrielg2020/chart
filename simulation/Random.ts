import type { Point } from '@chart/diagram';
import { vi } from 'vitest';

/** Chance that plays out the same way every time for one seed. */
export class Random {
	private state: number;

	constructor(seed: number) {
		this.state = seed;
	}

	/** From 0 up to but not including 1. Mulberry32, which is small, fast and even enough. */
	next(): number {
		this.state = (this.state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	}

	between(least: number, most: number): number {
		return least + this.next() * (most - least);
	}

	/** A whole number, both ends included. */
	whole(least: number, most: number): number {
		return Math.floor(this.between(least, most + 1));
	}

	chance(likelihood: number): boolean {
		return this.next() < likelihood;
	}

	pick<Item>(items: readonly Item[]): Item {
		return items[Math.floor(this.next() * items.length)] as Item;
	}

	point(reach: number): Point {
		return { x: this.whole(-reach, reach), y: this.whole(-reach, reach) };
	}
}

const startOfTime = Date.parse('2026-01-05T09:00:00.000Z');

/** Runs work with a clock and ids of its own, so that a seed always plays out the same way. */
export async function inSimulatedTime<Result>(
	random: Random,
	work: () => Promise<Result>,
): Promise<Result> {
	vi.useFakeTimers({ now: startOfTime });
	vi.stubGlobal('window', new EventTarget());
	vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
		const bytes = array as unknown as Uint8Array;
		for (let index = 0; index < bytes.length; index++) bytes[index] = random.whole(0, 255);
		return array;
	});
	try {
		return await work();
	} finally {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	}
}
