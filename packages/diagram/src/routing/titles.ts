import type { Point } from '../model/schema.ts';
import { type Box, roundCoordinate } from './box.ts';
import { TightMargin } from './channel.ts';
import type { Solid } from './solids.ts';

export interface Range {
	from: number;
	to: number;
}

export function titlesOf(frames: readonly Solid[]): Box[] {
	return frames.flatMap(({ title }) => (title ? [title] : []));
}

/** What titles take away from a run that covers `along`. `isAcross` means it goes left or right. */
function cutsBy(titles: readonly Box[], along: Range, isAcross: boolean): Range[] {
	return titles
		.filter((title) =>
			isAcross
				? title.left < along.to && title.right > along.from
				: title.top < along.to && title.bottom > along.from,
		)
		.map((title) => ({
			from: (isAcross ? title.top : title.left) - TightMargin,
			to: (isAcross ? title.bottom : title.right) + TightMargin,
		}));
}

/** The place nearest to `at` where a run passes beside every title, or `at` if there is none. */
export function besideTitles(
	at: number,
	range: Range,
	along: Range,
	isAcross: boolean,
	titles: readonly Box[],
): number {
	const cuts = cutsBy(titles, along, isAcross);
	const isFree = (place: number): boolean =>
		cuts.every(({ from, to }) => place <= from || place >= to);
	if (isFree(at)) return at;
	let best = at;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (const place of cuts.flatMap(({ from, to }) => [from, to])) {
		const distance = Math.abs(place - at);
		if (place < range.from || place > range.to || distance >= bestDistance) continue;
		if (!isFree(place)) continue;
		best = roundCoordinate(place);
		bestDistance = distance;
	}
	return best;
}

/** How far a run can move sideways before it meets a title that it now passes. */
export function rangeBesideTitles(from: Point, to: Point, titles: readonly Box[]): Range | null {
	const isAcross = from.y === to.y;
	const at = isAcross ? from.y : from.x;
	const along = isAcross
		? { from: Math.min(from.x, to.x), to: Math.max(from.x, to.x) }
		: { from: Math.min(from.y, to.y), to: Math.max(from.y, to.y) };
	const range = { from: Number.NEGATIVE_INFINITY, to: Number.POSITIVE_INFINITY };
	let isLimited = false;
	for (const cut of cutsBy(titles, along, isAcross)) {
		if (cut.to <= at + 0.01) range.from = Math.max(range.from, Math.min(at, cut.to));
		else if (cut.from >= at - 0.01) range.to = Math.min(range.to, Math.max(at, cut.from));
		else continue;
		isLimited = true;
	}
	return isLimited ? range : null;
}
