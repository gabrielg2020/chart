import { GridSize } from './settings.ts';

const closest = 14;

/** Distance between dots on the page. It doubles as you zoom out, so dots never crowd together. */
export function gridSpacing(zoom: number): number {
	let spacing = GridSize;
	while (spacing * zoom < closest) spacing *= 2;
	return spacing;
}
