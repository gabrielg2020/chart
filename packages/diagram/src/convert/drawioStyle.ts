const mostParts = 500;
/** No value that is read is longer. Pictures kept in the style are, and those are not read. */
const longestValue = 500;

/** The `key=value;` list that draw.io keeps in the `style` of a cell. */
export class DrawioStyle {
	readonly #values = new Map<string, string>();
	readonly #names = new Set<string>();

	constructor(source: string) {
		for (const part of source.split(';', mostParts)) {
			const equals = part.indexOf('=');
			if (equals === -1) {
				const name = part.slice(0, longestValue).trim();
				if (name !== '') this.#names.add(name);
			} else {
				const value = part.slice(equals + 1, equals + 1 + longestValue);
				this.#values.set(part.slice(0, Math.min(equals, longestValue)).trim(), value.trim());
			}
		}
	}

	/** Whether the style names a base style, such as `ellipse` or `edgeLabel`. */
	is(name: string): boolean {
		return this.#names.has(name);
	}

	get(key: string): string | undefined {
		return this.#values.get(key);
	}

	number(key: string): number | undefined {
		const value = Number.parseFloat(this.#values.get(key) ?? '');
		return Number.isFinite(value) ? value : undefined;
	}

	flag(key: string): boolean {
		return this.#values.get(key) === '1';
	}

	/** The shape to draw. A base style such as `ellipse` stands for the shape of the same name. */
	get shape(): string {
		const shape = this.#values.get('shape');
		if (shape) return shape;
		return [...this.#names].find((name) => baseShapes.has(name)) ?? '';
	}
}

const baseShapes = new Set([
	'actor',
	'cloud',
	'cylinder',
	'ellipse',
	'group',
	'hexagon',
	'image',
	'line',
	'rhombus',
	'swimlane',
	'text',
	'triangle',
]);
