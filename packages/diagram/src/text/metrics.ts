import metrics from '../generated/fontMetrics.json' with { type: 'json' };

export type FaceName = keyof typeof metrics;

const unitsPerEm = 1000;
const wideCharacter =
	/[\p{Extended_Pictographic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60]/u;
const invisibleCharacter = /[\p{Mark}\p{Cf}\p{Emoji_Modifier}]/u;
const flagLetter = /\p{Regional_Indicator}/u;
const zeroWidthJoiner = 0x200d;

class Face {
	readonly #widths = new Map<number, number>();
	readonly #leftClasses = new Map<number, number>();
	readonly #rightClasses = new Map<number, number>();
	readonly #kerning: Map<number, number>[];

	constructor(name: FaceName) {
		const face = metrics[name];
		for (const [first = 0, ...widths] of face.widths) {
			widths.forEach((width, index) => {
				this.#widths.set(first + index, width / unitsPerEm);
			});
		}
		indexClasses(face.left, this.#leftClasses);
		indexClasses(face.right, this.#rightClasses);
		this.#kerning = face.kerning.map((row) => {
			const adjustments = new Map<number, number>();
			for (let index = 0; index < row.length; index += 2) {
				adjustments.set(row[index] as number, (row[index + 1] as number) / unitsPerEm);
			}
			return adjustments;
		});
	}

	/** Width of one line, as a multiple of the font size. */
	measure(text: string): number {
		let total = 0;
		let previous = -1;
		for (const character of text) {
			const codePoint = character.codePointAt(0) as number;
			const isJoined = previous === zeroWidthJoiner && codePoint > 0xffff;
			if (!isJoined) total += this.#width(codePoint, character);
			if (previous !== -1) total += this.#kern(previous, codePoint);
			previous = codePoint;
		}
		return total;
	}

	#width(codePoint: number, character: string): number {
		const known = this.#widths.get(codePoint);
		if (known !== undefined) return known;
		const width = missingWidth(character);
		this.#widths.set(codePoint, width);
		return width;
	}

	#kern(left: number, right: number): number {
		const leftClass = this.#leftClasses.get(left);
		const rightClass = this.#rightClasses.get(right);
		if (leftClass === undefined || rightClass === undefined) return 0;
		return this.#kerning[leftClass]?.get(rightClass) ?? 0;
	}
}

function indexClasses(classes: string[], into: Map<number, number>): void {
	classes.forEach((characters, index) => {
		for (const character of characters) into.set(character.codePointAt(0) as number, index);
	});
}

function missingWidth(character: string): number {
	if (invisibleCharacter.test(character)) return 0;
	if (flagLetter.test(character)) return 0.5;
	return wideCharacter.test(character) ? 1 : 0.6;
}

const faces = new Map<FaceName, Face>();

export function getFace(name: FaceName): Face {
	let face = faces.get(name);
	if (!face) {
		face = new Face(name);
		faces.set(name, face);
	}
	return face;
}
