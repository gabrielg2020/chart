import type { Point } from '@chart/diagram';
import type { Box, Item } from './items.ts';

/** How much wider than high a page of unconnected things should come out. */
const pleasantShape = 1.7;

export function shiftPlaces(places: Box['places'], by: Point): Box['places'] {
	return places.map(({ item, at }) => ({ item, at: { x: at.x + by.x, y: at.y + by.y } }));
}

/** One under the other. */
export function stackBoxes(boxes: readonly (Box | null)[], gap: number): Box | null {
	const present = boxes.filter((box) => box !== null);
	if (present.length <= 1) return present[0] ?? null;
	const stacked: Box = { width: 0, height: 0, places: [] };
	for (const [index, box] of present.entries()) {
		const top = index === 0 ? 0 : stacked.height + gap;
		stacked.places.push(...shiftPlaces(box.places, { x: 0, y: top }));
		stacked.width = Math.max(stacked.width, box.width);
		stacked.height = top + box.height;
	}
	return stacked;
}

/** Whole diagrams side by side, in rows. */
export function shelveBoxes(boxes: readonly Box[], gap: number): Box | null {
	if (boxes.length === 0) return null;
	const area = boxes.reduce((sum, box) => sum + (box.width + gap) * (box.height + gap), 0);
	const widest = Math.max(...boxes.map((box) => box.width));
	const limit = Math.max(widest, Math.sqrt(area * pleasantShape));
	const packed: Box = { width: 0, height: 0, places: [] };
	let left = 0;
	let top = 0;
	for (const box of boxes) {
		if (left > 0 && left + box.width > limit) {
			left = 0;
			top = packed.height + gap;
		}
		packed.places.push(...shiftPlaces(box.places, { x: left, y: top }));
		packed.width = Math.max(packed.width, left + box.width);
		packed.height = Math.max(packed.height, top + box.height);
		left += box.width + gap;
	}
	return packed;
}

/** Single shapes in one row, or in one column with their middles lined up. */
export function lineUpItems(items: readonly Item[], gap: number, way: 'row' | 'column'): Box {
	const box: Box = { width: 0, height: 0, places: [] };
	const widest = Math.max(0, ...items.map(({ rect }) => rect.width));
	for (const [index, item] of items.entries()) {
		const { width, height } = item.rect;
		const before = index === 0 ? 0 : gap;
		if (way === 'row') {
			box.places.push({ item, at: { x: box.width + before, y: 0 } });
			box.width += before + width;
			box.height = Math.max(box.height, height);
		} else {
			box.places.push({ item, at: { x: (widest - width) / 2, y: box.height + before } });
			box.width = widest;
			box.height += before + height;
		}
	}
	return box;
}

/** Single shapes in rows and columns. */
export function gridItems(items: readonly Item[], gap: number): Box | null {
	if (items.length === 0) return null;
	const area = items.reduce((sum, { rect }) => sum + (rect.width + gap) * (rect.height + gap), 0);
	const average = items.reduce((sum, { rect }) => sum + rect.width + gap, 0) / items.length;
	const wanted = Math.round(Math.sqrt(area * pleasantShape) / average);
	const count = Math.min(items.length, Math.max(1, wanted));
	const rows = Array.from({ length: Math.ceil(items.length / count) }, (_, index) =>
		items.slice(index * count, (index + 1) * count),
	);
	const widths = Array.from({ length: count }, (_, column) =>
		Math.max(...rows.map((row) => row[column]?.rect.width ?? 0)),
	);
	const packed: Box = { width: 0, height: 0, places: [] };
	let top = 0;
	for (const row of rows) {
		let left = 0;
		for (const [column, item] of row.entries()) {
			const width = widths[column] as number;
			packed.places.push({ item, at: { x: left + (width - item.rect.width) / 2, y: top } });
			left += width + gap;
		}
		packed.width = Math.max(packed.width, left - gap);
		packed.height = top + Math.max(...row.map((item) => item.rect.height));
		top = packed.height + gap;
	}
	return packed;
}
