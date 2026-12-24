/** Two decimals are finer than any screen or print, and keep files short. */
export function round(value: number): number {
	return Math.round(value * 100) / 100;
}
