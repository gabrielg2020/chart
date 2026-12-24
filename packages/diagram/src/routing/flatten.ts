const curveSteps = 16;

/** Turns SVG path data made of absolute commands into flat x, y lists, one for each part. */
export function flattenPath(path: string): number[][] {
	const parts: number[][] = [];
	let part: number[] = [];
	let x = 0;
	let y = 0;
	let controlX = 0;
	let controlY = 0;
	const lineTo = (toX: number, toY: number): void => {
		part.push(toX, toY);
		x = toX;
		y = toY;
	};
	const cubicTo = (
		x1: number,
		y1: number,
		x2: number,
		y2: number,
		toX: number,
		toY: number,
	): void => {
		const fromX = x;
		const fromY = y;
		for (let step = 1; step <= curveSteps; step++) {
			const t = step / curveSteps;
			lineTo(cubicAt(fromX, x1, x2, toX, t), cubicAt(fromY, y1, y2, toY, t));
		}
		controlX = x2;
		controlY = y2;
	};
	for (const [, command = '', values = ''] of path.matchAll(/([MLHVCSQAZ])([^MLHVCSQAZ]*)/g)) {
		const numbers = (values.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
		const size = argumentCounts[command] ?? 0;
		if (command === 'Z') {
			lineTo(part[0] ?? x, part[1] ?? y);
			continue;
		}
		for (let index = 0; index + size <= numbers.length; index += size) {
			const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0] = numbers.slice(index, index + size);
			if (command === 'M' && index === 0) {
				part = [];
				parts.push(part);
				lineTo(a, b);
			} else if (command === 'M' || command === 'L') lineTo(a, b);
			else if (command === 'H') lineTo(a, y);
			else if (command === 'V') lineTo(x, a);
			else if (command === 'C') cubicTo(a, b, c, d, e, f);
			else if (command === 'S') cubicTo(2 * x - controlX, 2 * y - controlY, a, b, c, d);
			else if (command === 'Q')
				cubicTo(
					x + ((a - x) * 2) / 3,
					y + ((b - y) * 2) / 3,
					c + ((a - c) * 2) / 3,
					d + ((b - d) * 2) / 3,
					c,
					d,
				);
			else if (command === 'A') {
				for (const [toX, toY] of arcPoints(x, y, a, b, d === 1, e === 1, f, g)) lineTo(toX, toY);
			}
		}
	}
	return parts;
}

const argumentCounts: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7 };

export function cubicAt(from: number, a: number, b: number, to: number, t: number): number {
	const s = 1 - t;
	return s * s * s * from + 3 * s * s * t * a + 3 * s * t * t * b + t * t * t * to;
}

/** Points along an upright elliptical arc. Follows the conversion in the SVG specification. */
function arcPoints(
	fromX: number,
	fromY: number,
	radiusX: number,
	radiusY: number,
	isLarge: boolean,
	isClockwise: boolean,
	toX: number,
	toY: number,
): [number, number][] {
	if (radiusX === 0 || radiusY === 0 || (fromX === toX && fromY === toY)) return [[toX, toY]];
	const halfX = (fromX - toX) / 2;
	const halfY = (fromY - toY) / 2;
	const stretch = Math.max(1, Math.hypot(halfX / radiusX, halfY / radiusY));
	const rx = radiusX * stretch;
	const ry = radiusY * stretch;
	const spread = (rx * halfY) ** 2 + (ry * halfX) ** 2;
	const factor =
		(isLarge === isClockwise ? -1 : 1) * Math.sqrt(Math.max(0, (rx * ry) ** 2 / spread - 1));
	const offsetX = (factor * rx * halfY) / ry;
	const offsetY = (-factor * ry * halfX) / rx;
	const centreX = offsetX + (fromX + toX) / 2;
	const centreY = offsetY + (fromY + toY) / 2;
	const start = Math.atan2((halfY - offsetY) / ry, (halfX - offsetX) / rx);
	const end = Math.atan2((-halfY - offsetY) / ry, (-halfX - offsetX) / rx);
	let sweep = end - start;
	if (isClockwise && sweep < 0) sweep += Math.PI * 2;
	if (!isClockwise && sweep > 0) sweep -= Math.PI * 2;
	const steps = Math.max(2, Math.ceil((Math.abs(sweep) / Math.PI) * 24));
	return Array.from({ length: steps }, (_, index): [number, number] => {
		if (index === steps - 1) return [toX, toY];
		const angle = start + (sweep * (index + 1)) / steps;
		return [centreX + rx * Math.cos(angle), centreY + ry * Math.sin(angle)];
	});
}
