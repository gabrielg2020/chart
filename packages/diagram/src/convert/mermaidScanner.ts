/** Something in the source that makes no sense where it is. The reader skips to the next line. */
export class MermaidSyntaxError extends Error {
	readonly code = 'MERMAID_SYNTAX';
	readonly userMessage = 'A line of this Mermaid diagram could not be read.';

	constructor(message: string) {
		super(message);
		this.name = 'MermaidSyntaxError';
	}
}

const mostLooseText = 2_000;
const pairs: Record<string, string> = { '[': ']', '(': ')', '{': '}' };

/** Walks over Mermaid source from start to end. It only ever moves forward. */
export class MermaidScanner {
	#position = 0;
	/** Marks known to be missing from a place onwards, so that nothing is searched for twice. */
	readonly #missingFrom = new Map<string, number>();

	constructor(private readonly source: string) {}

	get position(): number {
		return this.#position;
	}

	get isAtEnd(): boolean {
		return this.#position >= this.source.length;
	}

	/** Goes back to a place noted earlier on the same statement. */
	returnTo(position: number): void {
		this.#position = position;
	}

	startsWith(text: string): boolean {
		return this.source.startsWith(text, this.#position);
	}

	/** Takes what a sticky pattern finds right here. */
	take(pattern: RegExp): RegExpExecArray | null {
		pattern.lastIndex = this.#position;
		const match = pattern.exec(this.source);
		if (match) this.#position = pattern.lastIndex;
		return match;
	}

	skipSpaces(): void {
		this.take(/[ \t]*/y);
	}

	/** Past spaces, empty lines, semicolons and comments to the next statement. */
	skipToStatement(): void {
		while (this.take(/[\s;]+/y) || this.take(/%%[^\n]*/y));
	}

	/** Whether nothing but a comment is left before the end of the statement. */
	isAtStatementEnd(): boolean {
		this.skipSpaces();
		return this.isAtEnd || /[\n\r;]/.test(this.#current()) || this.startsWith('%%');
	}

	/** The rest of the line. A semicolon ends it too, unless it is in quotes or ends an entity. */
	takeStatement(): string {
		const start = this.#position;
		let isQuoted = false;
		while (!this.isAtEnd) {
			const character = this.#current();
			if (character === '\n') break;
			if (character === '"') isQuoted = !isQuoted;
			if (character === ';' && !isQuoted && !/#\w{1,31}$/.test(this.#before(start, 33))) break;
			this.#position += 1;
		}
		return this.source.slice(start, this.#position).trim();
	}

	skipLine(): void {
		const end = this.source.indexOf('\n', this.#position);
		this.#position = end === -1 ? this.source.length : end + 1;
	}

	/** Past the next of these marks, or nowhere when there is none left. */
	skipPast(mark: string): boolean {
		const found = this.#find(mark);
		if (found === -1) return false;
		this.#position = found + mark.length;
		return true;
	}

	/**
	 * Takes text up to a closing mark, with or without quotes. Null, and no step taken, when the
	 * mark is not there. Unquoted text may hold brackets of its own as long as they pair up.
	 */
	takeUntil(closer: string): string | null {
		const start = this.#position;
		const opening = this.take(/\s*"/y);
		const quoted = opening && this.#find('"') !== -1 ? this.take(/([^"]*)"\s*/y) : null;
		if (quoted) {
			if (this.startsWith(closer)) {
				this.#position += closer.length;
				return `"${quoted[1] ?? ''}"`;
			}
		}
		this.#position = start;
		const end = this.#closingIndex(closer);
		if (end === -1) return null;
		this.#position = end + closer.length;
		return this.source.slice(start, end);
	}

	#current(): string {
		return this.source[this.#position] ?? '';
	}

	#before(start: number, length: number): string {
		return this.source.slice(Math.max(start, this.#position - length), this.#position);
	}

	#find(mark: string): number {
		if (this.#position >= (this.#missingFrom.get(mark) ?? Number.POSITIVE_INFINITY)) return -1;
		const found = this.source.indexOf(mark, this.#position);
		if (found === -1) this.#missingFrom.set(mark, this.#position);
		return found;
	}

	#closingIndex(closer: string): number {
		const lineEnd = this.#find('\n');
		const limit = lineEnd === -1 ? this.source.length : lineEnd;
		const opener = Object.keys(pairs).find((key) => pairs[key] === closer);
		if (opener) {
			let depth = 0;
			for (let index = this.#position; index < limit; index += 1) {
				const character = this.source[index];
				if (character === opener) depth += 1;
				if (character !== closer) continue;
				if (depth === 0) return index;
				depth -= 1;
			}
		}
		const end = this.#find(closer);
		if (end === -1 || end < limit) return end;
		// Text over several lines is allowed, but a bracket that is never closed must not eat the rest.
		if (end - this.#position > mostLooseText) return -1;
		return /[[\]{}()|]|--|==/.test(this.source.slice(this.#position, end)) ? -1 : end;
	}
}
