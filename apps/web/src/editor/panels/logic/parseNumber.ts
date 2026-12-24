/** Accepts sums such as `120+40`, because working out a position is what people use it for. */
export function parseNumber(typed: string): number | null {
	const match = /^\s*(-?\d*[.,]?\d+)\s*(?:([-+*/])\s*(\d*[.,]?\d+))?\s*(?:px|%)?\s*$/.exec(typed);
	if (!match) return null;
	const first = Number(match[1]?.replace(',', '.'));
	if (!match[2]) return first;
	const second = Number(match[3]?.replace(',', '.'));
	const result = {
		'+': first + second,
		'-': first - second,
		'*': first * second,
		'/': first / second,
	}[match[2]];
	return result !== undefined && Number.isFinite(result) ? result : null;
}
