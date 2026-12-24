import type { Point } from '../model/schema.ts';
import { DirectionX, DirectionY } from './box.ts';
import type { Port } from './ends.ts';
import { distanceBetween } from './polyline.ts';

const wrongWayCost = 400;

/** The pair of sides for a line that goes straight there, or curves. */
export function chooseDirect(
	sources: readonly Port[],
	targets: readonly Port[],
	waypoints: readonly Point[],
	isCurved: boolean,
): [Port, Port] {
	const sideWeight = isCurved ? 2 : 0.4;
	const firstBend = waypoints[0];
	const lastBend = waypoints.at(-1);
	let best = [sources[0], targets[0]] as [Port, Port];
	let bestCost = Number.POSITIVE_INFINITY;
	for (const source of sources) {
		for (const target of targets) {
			const next = firstBend ?? target.point;
			const before = lastBend ?? source.point;
			const cost =
				distanceBetween(source.point, next) +
				distanceBetween(before, target.point) +
				(source.cost + target.cost) * sideWeight +
				wrongWay(source, next) +
				wrongWay(target, before);
			if (cost < bestCost - 1e-6) {
				best = [source, target];
				bestCost = cost;
			}
		}
	}
	return best;
}

/** Leaving a shape on the far side would take the line back through it. */
function wrongWay({ direction, base }: Port, to: Point): number {
	if (direction === null) return 0;
	const ahead =
		(to.x - base.x) * (DirectionX[direction] as number) +
		(to.y - base.y) * (DirectionY[direction] as number);
	return ahead > 0 ? 0 : wrongWayCost;
}

export function unitVector(port: Port): Point | null {
	if (port.direction === null) return null;
	return {
		x: DirectionX[port.direction] as number,
		y: DirectionY[port.direction] as number,
	};
}
