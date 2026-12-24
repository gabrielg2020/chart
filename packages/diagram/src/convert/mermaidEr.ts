import type { Marker } from '../model/schema.ts';
import { ConversionError } from './ConversionError.ts';
import type { FlowLimits } from './mermaidFlow.ts';
import { addClasses, parseMermaidStyle } from './mermaidStyle.ts';
import { readMermaidText } from './mermaidText.ts';
import type { Warnings } from './warnings.ts';

export interface ErEntity {
	name: string;
	title: string | null;
	rows: string[];
	/** What the source says about single fields. */
	comments: string[];
	classes: string[];
	style: Map<string, string>;
}

export interface ErRelation {
	from: string;
	to: string;
	text: string;
	isDashed: boolean;
	startMarker: Marker;
	endMarker: Marker;
}

export interface ErGraph {
	entities: Map<string, ErEntity>;
	relations: ErRelation[];
	classDefs: Map<string, Map<string, string>>;
}

const mostSkippedLines = 5;
const mostRows = 500;
const longestLine = 1_000;

const entityName = String.raw`(?:"[^"]+"|[\p{L}\p{N}_][\p{L}\p{N}_.*-]*)`;
/** Longest first, because `one or more` begins with `one`. */
const cardinalityWords: readonly [words: RegExp, marker: Marker][] = [
	[/^(?:one or more|one or many|many\(1\)|1\+)$/, 'one-or-many'],
	[/^(?:zero or more|zero or many|many\(0\)|0\+)$/, 'zero-or-many'],
	[/^(?:one or zero|zero or one)$/, 'zero-or-one'],
	[/^(?:only one|1)$/, 'one'],
];
const words = String.raw`one or more|one or many|many\(1\)|1\+|zero or more|zero or many|many\(0\)|0\+|one or zero|zero or one|only one|1`;
const symbolRelation = new RegExp(
	String.raw`^(${entityName})\s*(\|o|\|\||\}o|\}\|)(--|\.\.|-\.|\.-)(o\||\|\||o\{|\|\{)\s*(${entityName})\s*(?::([\s\S]*))?$`,
	'u',
);
const wordRelation = new RegExp(
	String.raw`^(${entityName})\s+(${words})\s+(to|optionally to)\s+(${words})\s+(${entityName})\s*(?::([\s\S]*))?$`,
	'u',
);
const entityLine = new RegExp(
	String.raw`^(${entityName})\s*(?:\[\s*([^\]]*)\])?\s*(?::::([\w,-]+))?\s*(\{)?\s*(?:([^}]*)\})?$`,
	'u',
);
const attribute =
	/^([^\s"]+(?:\([^)]*\))?)\s+(\*?[^\s"]+)(?:\s+((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*))?(?:\s*"([^"]*)")?$/;

const symbolMarkers: Record<string, Marker> = {
	'||': 'one',
	'|o': 'zero-or-one',
	'o|': 'zero-or-one',
	'}|': 'one-or-many',
	'|{': 'one-or-many',
	'}o': 'zero-or-many',
	'o{': 'zero-or-many',
};

function markerForWords(text: string): Marker {
	return cardinalityWords.find(([pattern]) => pattern.test(text))?.[1] ?? 'one';
}

/** Reads the lines of an entity relationship diagram, which start after its first line. */
export class ErReader {
	readonly #graph: ErGraph = { entities: new Map(), relations: [], classDefs: new Map() };
	#open: ErEntity | null = null;
	#skipped = 0;

	constructor(
		private readonly source: string,
		private readonly limits: FlowLimits,
		private readonly warnings: Warnings,
	) {}

	read(): ErGraph {
		for (const [index, line] of this.source.split('\n').entries()) {
			if (line.length > longestLine) {
				this.#noteSkipped(index);
				continue;
			}
			// Runs of spaces mean nothing, and the patterns below would try every way to share them out.
			const text = line.trim().replace(/\s+/g, ' ');
			if (text === '' || text.startsWith('%%') || this.#readLine(text)) continue;
			this.#noteSkipped(index);
		}
		if (this.#skipped > mostSkippedLines) {
			this.warnings.add(`${this.#skipped - mostSkippedLines} more lines could not be read.`);
		}
		if (this.#graph.entities.size === 0 && this.#skipped > 0) {
			throw new ConversionError(
				'No line could be read',
				'MERMAID_INVALID',
				'None of this Mermaid diagram could be read.',
			);
		}
		return this.#graph;
	}

	#noteSkipped(index: number): void {
		this.#skipped += 1;
		if (this.#skipped > mostSkippedLines) return;
		this.warnings.add(`Line ${index + 1} could not be read and was left out.`);
	}

	#readLine(line: string): boolean {
		if (this.#open) return this.#readAttribute(this.#open, line);
		if (/^(?:direction|title|accTitle|accDescr)\b/.test(line)) return true;
		return this.#readLooks(line) || this.#readRelation(line) || this.#readEntity(line);
	}

	#readAttribute(entity: ErEntity, line: string): boolean {
		if (line.startsWith('}')) {
			this.#open = null;
			return true;
		}
		const isLast = line.endsWith('}');
		const [, type, name, keys, comment] =
			attribute.exec(isLast ? line.slice(0, -1).trim() : line) ?? [];
		if (isLast) this.#open = null;
		if (!type || !name) return false;
		if (entity.rows.length < mostRows) {
			entity.rows.push(`${name}: ${type}${keys ? ` ${keys.replace(/\s*,\s*/g, ', ')}` : ''}`);
			if (comment) entity.comments.push(`${name}: ${comment}`);
		}
		return true;
	}

	#readRelation(line: string): boolean {
		const symbols = symbolRelation.exec(line);
		const spelt = symbols ? null : wordRelation.exec(line);
		const [, from, start, middle, end, to, text] = symbols ?? spelt ?? [];
		if (!from || !start || !middle || !end || !to) return false;
		if (this.#graph.relations.length >= this.limits.edges) this.#refuse();
		this.#graph.relations.push({
			from: this.#entity(from).name,
			to: this.#entity(to).name,
			text: readMermaidText(text ?? '').text,
			isDashed: symbols ? middle !== '--' : middle !== 'to',
			startMarker: symbols ? (symbolMarkers[start] ?? 'one') : markerForWords(start),
			endMarker: symbols ? (symbolMarkers[end] ?? 'one') : markerForWords(end),
		});
		return true;
	}

	#readEntity(line: string): boolean {
		const [, name, title, classes, brace, fields] = entityLine.exec(line) ?? [];
		if (!name || (fields !== undefined && !brace)) return false;
		const entity = this.#entity(name);
		if (title) entity.title = readMermaidText(title).text;
		if (classes) addClasses(entity.classes, classes);
		if (!brace) return true;
		if (fields === undefined) this.#open = entity;
		else if (fields.trim()) this.#readAttribute(entity, fields.trim());
		return true;
	}

	#readLooks(line: string): boolean {
		const [, kind, names = '', rest = ''] =
			/^(style|classDef|class)\s+([^\s,]+(?:\s*,\s*[^\s,]+)*)\s+(\S.*)$/.exec(line) ?? [];
		if (!kind) return false;
		const parsed = parseMermaidStyle(rest);
		for (const name of names.split(',').map((part) => part.trim())) {
			if (kind === 'classDef') this.#graph.classDefs.set(name, parsed);
			const entity = this.#graph.entities.get(name);
			if (kind === 'class' && entity) addClasses(entity.classes, rest);
			if (kind !== 'style' || !entity) continue;
			for (const [key, value] of parsed) entity.style.set(key, value);
		}
		return true;
	}

	#entity(source: string): ErEntity {
		const name = source.replace(/^"|"$/g, '');
		let entity = this.#graph.entities.get(name);
		if (entity) return entity;
		if (this.#graph.entities.size >= this.limits.nodes) this.#refuse();
		entity = { name, title: null, rows: [], comments: [], classes: [], style: new Map() };
		this.#graph.entities.set(name, entity);
		return entity;
	}

	#refuse(): never {
		throw new ConversionError(
			'The Mermaid diagram is too large',
			'MERMAID_TOO_LARGE',
			`A page can hold up to ${this.limits.nodes} tables and ${this.limits.edges} lines. This diagram has more.`,
		);
	}
}
