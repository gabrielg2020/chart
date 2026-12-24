import type { Point } from '../model/schema.ts';
import type { Box } from './box.ts';
import { Margin } from './grid.ts';
import { roundPoint, withoutRetreats } from './polyline.ts';
import type { Solid } from './solids.ts';

/** Space for a run to move sideways in, as positions across it. */
export interface Channel {
	/** The nearest shape on each side. */
	low: number;
	high: number;
	/** The run is on top of a shape already, so moving it helps nobody. */
	isInsideShape: boolean;
}

const spanPad = 6;
const frameClearance = 10;
/** The least space left beside a run when there is not enough for a full margin. */
export const TightMargin = 5;

/** `isUpright` means the run goes up and down, so it can move left and right. */
export function channelAround(
	at: number,
	from: number,
	to: number,
	isUpright: boolean,
	bodies: readonly Box[],
): Channel {
	const start = Math.min(from, to) - spanPad;
	const end = Math.max(from, to) + spanPad;
	const channel: Channel = {
		low: Number.NEGATIVE_INFINITY,
		high: Number.POSITIVE_INFINITY,
		isInsideShape: false,
	};
	for (const body of bodies) {
		const near = isUpright ? body.top : body.left;
		const far = isUpright ? body.bottom : body.right;
		if (near >= end || far <= start) continue;
		const low = isUpright ? body.left : body.top;
		const high = isUpright ? body.right : body.bottom;
		if (high <= at) channel.low = Math.max(channel.low, high);
		else if (low >= at) channel.high = Math.min(channel.high, low);
		else channel.isInsideShape = true;
	}
	return channel;
}

/** The part of a channel that keeps a full margin, or its middle when it is too narrow for that. */
function comfortableRange(channel: Channel): { low: number; high: number } {
	const low = channel.low + Margin;
	const high = channel.high - Margin;
	if (low <= high) return { low, high };
	const middle = (channel.low + channel.high) / 2;
	return { low: middle, high: middle };
}

/**
 * Moves the middle runs of a line to the middle of the space they pass through. Only runs that
 * join two lines heading the same way are moved, because that changes neither length nor bends.
 */
export function centreRuns(
	points: readonly Point[],
	bodies: readonly Box[],
	frames: readonly Solid[],
): Point[] {
	const centred = points.map((point) => ({ ...point }));
	for (let index = 1; index + 2 < centred.length; index++) {
		const before = centred[index - 1] as Point;
		const start = centred[index] as Point;
		const end = centred[index + 1] as Point;
		const after = centred[index + 2] as Point;
		const isUpright = start.x === end.x;
		const at = isUpright ? start.x : start.y;
		const low = isUpright ? Math.min(before.x, after.x) : Math.min(before.y, after.y);
		const high = isUpright ? Math.max(before.x, after.x) : Math.max(before.y, after.y);
		if (at <= low || at >= high) continue;
		const from = isUpright ? start.y : start.x;
		const to = isUpright ? end.y : end.x;
		const channel = channelAround(at, from, to, isUpright, bodies);
		if (channel.isInsideShape) continue;
		const room = comfortableRange(channel);
		const limits = { low: Math.max(room.low, low), high: Math.min(room.high, high) };
		for (const { title } of frames) {
			if (!title) continue;
			for (const [corner, far] of [
				[from, isUpright ? before.x : before.y],
				[to, isUpright ? after.x : after.y],
			] as const) {
				keepOffTitle(limits, title, isUpright, corner, at, far);
			}
		}
		const cuts = frameCuts(from, to, isUpright, frames);
		const middle = middleOfWidestGap(limits.low, limits.high, cuts);
		if (middle === null) continue;
		if (isUpright) {
			start.x = middle;
			end.x = middle;
		} else {
			start.y = middle;
			end.y = middle;
		}
	}
	return withoutRetreats(centred.map(roundPoint));
}

/**
 * Moving a run makes one of its neighbours longer. Stops that neighbour from reaching over a
 * container's title when it does not do so already.
 */
function keepOffTitle(
	limits: { low: number; high: number },
	title: Box,
	isUpright: boolean,
	corner: number,
	at: number,
	far: number,
): void {
	const near = isUpright ? title.top : title.left;
	const end = isUpright ? title.bottom : title.right;
	if (corner <= near - TightMargin || corner >= end + TightMargin) return;
	const low = (isUpright ? title.left : title.top) - TightMargin;
	const high = (isUpright ? title.right : title.bottom) + TightMargin;
	if (far >= high && at >= high) limits.low = Math.max(limits.low, high);
	if (far <= low && at <= low) limits.high = Math.min(limits.high, low);
}

type Cut = [from: number, to: number];

/** Positions where a run would lie along a container's border or cross its title. */
function frameCuts(from: number, to: number, isUpright: boolean, frames: readonly Solid[]): Cut[] {
	const start = Math.min(from, to);
	const end = Math.max(from, to);
	const cuts: Cut[] = [];
	for (const { rect, title } of frames) {
		const near = isUpright ? rect.top : rect.left;
		const far = isUpright ? rect.bottom : rect.right;
		if (near < end && far > start) {
			for (const border of isUpright ? [rect.left, rect.right] : [rect.top, rect.bottom]) {
				cuts.push([border - frameClearance, border + frameClearance]);
			}
		}
		if (!title) continue;
		if ((isUpright ? title.top : title.left) >= end) continue;
		if ((isUpright ? title.bottom : title.right) <= start) continue;
		cuts.push(
			isUpright
				? [title.left - TightMargin, title.right + TightMargin]
				: [title.top - TightMargin, title.bottom + TightMargin],
		);
	}
	return cuts;
}

function middleOfWidestGap(low: number, high: number, cuts: Cut[]): number | null {
	if (low > high) return null;
	let best: Cut | null = null;
	let from = low;
	for (const [cutFrom, cutTo] of [...cuts, [high, high] as Cut].sort((a, b) => a[0] - b[0])) {
		const to = Math.min(cutFrom, high);
		if (to >= from && (best === null || to - from > best[1] - best[0] + 0.5)) best = [from, to];
		from = Math.max(from, cutTo);
		if (from > high) break;
	}
	return best ? (best[0] + best[1]) / 2 : (low + high) / 2;
}
