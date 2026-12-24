export type InflateProblem = 'malformed' | 'too-large';

export class InflateError extends Error {
	readonly code = 'INFLATE_FAILED';

	constructor(
		message: string,
		public readonly problem: InflateProblem,
	) {
		super(message);
		this.name = 'InflateError';
	}
}

const longestCode = 15;
const codeLengthOrder = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const lengthBases = [
	3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
	163, 195, 227, 258,
];
const lengthExtraBits = [
	0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const distanceBases = [
	1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
	3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const distanceExtraBits = [
	0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];

/** A canonical Huffman code: how many codes have each length, and the symbols in code order. */
interface HuffmanTable {
	counts: Uint16Array;
	symbols: Uint16Array;
}

function buildTable(lengths: ArrayLike<number>): HuffmanTable {
	const counts = new Uint16Array(longestCode + 1);
	for (let symbol = 0; symbol < lengths.length; symbol += 1) {
		counts[lengths[symbol] as number] = (counts[lengths[symbol] as number] as number) + 1;
	}
	counts[0] = 0;
	const offsets = new Uint16Array(longestCode + 2);
	for (let length = 1; length <= longestCode; length += 1) {
		offsets[length + 1] = (offsets[length] as number) + (counts[length] as number);
	}
	const symbols = new Uint16Array(lengths.length);
	for (let symbol = 0; symbol < lengths.length; symbol += 1) {
		const length = lengths[symbol] as number;
		if (length === 0) continue;
		const offset = offsets[length] as number;
		symbols[offset] = symbol;
		offsets[length] = offset + 1;
	}
	return { counts, symbols };
}

const fixedLiterals = buildTable(
	Array.from({ length: 288 }, (_, symbol) => {
		if (symbol < 144) return 8;
		if (symbol < 256) return 9;
		return symbol < 280 ? 7 : 8;
	}),
);
const fixedDistances = buildTable(new Array<number>(30).fill(5));

/**
 * Unpacks raw DEFLATE data (RFC 1951), which is how draw.io compresses a page. Written here
 * because this package runs in the browser and on the server, where the built-in ways to do it
 * differ and one of them is asynchronous.
 */
export function inflateRaw(input: Uint8Array, maxOutput: number): Uint8Array {
	let position = 0;
	let bitBuffer = 0;
	let bitCount = 0;
	let output = new Uint8Array(Math.min(maxOutput, Math.max(1024, input.length * 4)));
	let size = 0;

	const readBits = (count: number): number => {
		while (bitCount < count) {
			if (position >= input.length) throw new InflateError('The data ends early', 'malformed');
			bitBuffer |= (input[position] as number) << bitCount;
			position += 1;
			bitCount += 8;
		}
		const value = bitBuffer & ((1 << count) - 1);
		bitBuffer >>>= count;
		bitCount -= count;
		return value;
	};
	const readSymbol = (table: HuffmanTable): number => {
		let code = 0;
		let first = 0;
		let index = 0;
		for (let length = 1; length <= longestCode; length += 1) {
			code |= readBits(1);
			const count = table.counts[length] as number;
			if (code - count < first) return table.symbols[index + code - first] as number;
			index += count;
			first = (first + count) << 1;
			code <<= 1;
		}
		throw new InflateError('Not a known code', 'malformed');
	};
	const makeRoom = (extra: number): void => {
		if (size + extra <= output.length) return;
		if (size + extra > maxOutput) throw new InflateError('Unpacks to too much', 'too-large');
		const larger = new Uint8Array(Math.min(maxOutput, Math.max(size + extra, output.length * 2)));
		larger.set(output);
		output = larger;
	};

	const copyStored = (): void => {
		bitBuffer = 0;
		bitCount = 0;
		const length = readBits(16);
		const complement = readBits(16);
		if (length !== (~complement & 0xffff) || position + length > input.length) {
			throw new InflateError('A stored block has the wrong length', 'malformed');
		}
		makeRoom(length);
		output.set(input.subarray(position, position + length), size);
		position += length;
		size += length;
	};
	const readTables = (): [HuffmanTable, HuffmanTable] => {
		const literalCount = readBits(5) + 257;
		const distanceCount = readBits(5) + 1;
		const codeCount = readBits(4) + 4;
		const codeLengths = new Uint8Array(19);
		for (let index = 0; index < codeCount; index += 1) {
			codeLengths[codeLengthOrder[index] as number] = readBits(3);
		}
		const codeTable = buildTable(codeLengths);
		const lengths = new Uint8Array(literalCount + distanceCount);
		let index = 0;
		while (index < lengths.length) {
			const symbol = readSymbol(codeTable);
			if (symbol < 16) {
				lengths[index] = symbol;
				index += 1;
				continue;
			}
			if (symbol === 16 && index === 0) {
				throw new InflateError('Nothing to repeat', 'malformed');
			}
			const value = symbol === 16 ? (lengths[index - 1] as number) : 0;
			const repeat =
				symbol === 16 ? 3 + readBits(2) : symbol === 17 ? 3 + readBits(3) : 11 + readBits(7);
			if (index + repeat > lengths.length) {
				throw new InflateError('Too many code lengths', 'malformed');
			}
			lengths.fill(value, index, index + repeat);
			index += repeat;
		}
		return [
			buildTable(lengths.subarray(0, literalCount)),
			buildTable(lengths.subarray(literalCount)),
		];
	};
	const readCompressed = (literals: HuffmanTable, distances: HuffmanTable): void => {
		for (;;) {
			const symbol = readSymbol(literals);
			if (symbol === 256) return;
			if (symbol < 256) {
				makeRoom(1);
				output[size] = symbol;
				size += 1;
				continue;
			}
			const lengthIndex = symbol - 257;
			const lengthBase = lengthBases[lengthIndex];
			if (lengthBase === undefined) throw new InflateError('Not a known length', 'malformed');
			const length = lengthBase + readBits(lengthExtraBits[lengthIndex] as number);
			const distanceIndex = readSymbol(distances);
			const distanceBase = distanceBases[distanceIndex];
			if (distanceBase === undefined) {
				throw new InflateError('Not a known distance', 'malformed');
			}
			const distance = distanceBase + readBits(distanceExtraBits[distanceIndex] as number);
			if (distance > size) throw new InflateError('Points before the start', 'malformed');
			makeRoom(length);
			for (let count = 0; count < length; count += 1) {
				output[size] = output[size - distance] as number;
				size += 1;
			}
		}
	};

	let isLast = false;
	while (!isLast) {
		isLast = readBits(1) === 1;
		const type = readBits(2);
		if (type === 0) copyStored();
		else if (type === 1) readCompressed(fixedLiterals, fixedDistances);
		else if (type === 2) readCompressed(...readTables());
		else throw new InflateError('Not a known block type', 'malformed');
	}
	return output.subarray(0, size);
}
