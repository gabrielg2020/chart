import { LinkSchema, type Marker } from '../model/schema.ts';
import { ConversionError } from './ConversionError.ts';
import { MermaidScanner, MermaidSyntaxError } from './mermaidScanner.ts';
import { BracketShapes, findNamedShape, isSmallCircle } from './mermaidShapes.ts';
import { addClasses, parseMermaidStyle } from './mermaidStyle.ts';
import { type MermaidText, readMermaidText } from './mermaidText.ts';
import type { Warnings } from './warnings.ts';

export interface FlowNode {
	id: string;
	label: MermaidText | null;
	shapeId: string | null;
	isSmall: boolean;
	/** Whether the source asked for a shape that says something, so no icon may replace it. */
	isPlain: boolean;
	iconName: string | null;
	classes: string[];
	style: Map<string, string>;
	link: string | null;
	parentId: string | null;
}

export interface FlowEdge {
	id: string;
	from: string;
	to: string;
	label: MermaidText | null;
	line: 'solid' | 'dotted' | 'thick' | 'invisible';
	startMarker: Marker;
	endMarker: Marker;
	style: Map<string, string>;
}

export interface FlowGroup {
	id: string;
	title: MermaidText;
	classes: string[];
	style: Map<string, string>;
	parentId: string | null;
	mentions: Set<string>;
}

export interface FlowGraph {
	nodes: Map<string, FlowNode>;
	groups: Map<string, FlowGroup>;
	edges: FlowEdge[];
	classDefs: Map<string, Map<string, string>>;
}

export interface FlowLimits {
	nodes: number;
	edges: number;
}

const idPattern = /(?:[\p{L}\p{N}_!#$'*+.?\\/`]|%(?!%)|-(?![->.])|=(?!=)|:(?!::))+/uy;
const mostSkippedLines = 5;
const mostUnreadable = 2_000;
const mostDepth = 50;

const fullLinks: readonly [pattern: RegExp, line: FlowEdge['line']][] = [
	[/[xo<]?--+[-xo>]/y, 'solid'],
	[/[xo<]?==+[=xo>]/y, 'thick'],
	[/[xo<]?-?\.+-[xo>]?/y, 'dotted'],
	[/~~~+/y, 'invisible'],
];

const openLinks: readonly [start: RegExp, end: RegExp, line: FlowEdge['line']][] = [
	[/[xo<]?--/y, /--+[-xo>]/g, 'solid'],
	[/[xo<]?==/y, /==+[=xo>]/g, 'thick'],
	[/[xo<]?-\./y, /\.+-[xo>]?/g, 'dotted'],
];

const startMarkers: Record<string, Marker> = { x: 'one', o: 'circle', '<': 'arrow' };
const endMarkers: Record<string, Marker> = { x: 'one', o: 'circle', '>': 'arrow' };

type FlowLink = Omit<FlowEdge, 'id' | 'from' | 'to' | 'style'> & { id: string | null };

/** Reads the statements of a flowchart, which start after its first line. */
export class FlowReader {
	readonly #graph: FlowGraph = {
		nodes: new Map(),
		groups: new Map(),
		edges: [],
		classDefs: new Map(),
	};
	readonly #scanner: MermaidScanner;
	readonly #open: FlowGroup[] = [];
	readonly #edgesById = new Map<string, FlowEdge>();
	/** The look of every line that says nothing else. */
	readonly #everyLink = new Map<string, string>();
	/** Shapes first named in the statement being read. */
	#fresh: string[] = [];
	#skipped = 0;
	#read = 0;

	constructor(
		private readonly source: string,
		private readonly limits: FlowLimits,
		private readonly warnings: Warnings,
	) {
		this.#scanner = new MermaidScanner(source);
	}

	read(): FlowGraph {
		const scanner = this.#scanner;
		for (;;) {
			scanner.skipToStatement();
			if (scanner.isAtEnd) break;
			const start = scanner.position;
			this.#fresh = [];
			try {
				this.#readStatement();
				if (!scanner.isAtStatementEnd()) throw new MermaidSyntaxError('Text after a statement');
				this.#read += 1;
			} catch (error) {
				if (!(error instanceof MermaidSyntaxError)) throw error;
				this.#noteSkipped(start);
				this.#dropStrays();
				scanner.returnTo(Math.max(start, scanner.position));
				scanner.skipLine();
			}
		}
		while (this.#open.length > 0) this.#closeGroup();
		if (this.#everyLink.size > 0) {
			for (const edge of this.#graph.edges) {
				edge.style = new Map([...this.#everyLink, ...edge.style]);
			}
		}
		if (this.#read === 0 && this.#skipped > 0) {
			throw new ConversionError(
				'No statement could be read',
				'MERMAID_INVALID',
				'None of this Mermaid diagram could be read.',
			);
		}
		if (this.#skipped > mostSkippedLines) {
			this.warnings.add(`${this.#skipped - mostSkippedLines} more lines could not be read.`);
		}
		return this.#graph;
	}

	/** The first words of a line that turns out not to be a statement are not shapes. */
	#dropStrays(): void {
		for (const id of this.#fresh) {
			if (this.#graph.edges.some(({ from, to }) => from === id || to === id)) continue;
			this.#graph.nodes.delete(id);
			for (const group of this.#open) group.mentions.delete(id);
		}
	}

	#noteSkipped(position: number): void {
		this.#skipped += 1;
		if (this.#skipped > mostUnreadable) {
			throw new ConversionError(
				`More than ${mostUnreadable} lines could not be read`,
				'MERMAID_INVALID',
				'Most of this Mermaid diagram could not be read.',
			);
		}
		if (this.#skipped > mostSkippedLines) return;
		const line = this.source.slice(0, position).split('\n').length;
		this.warnings.add(`Line ${line} could not be read and was left out.`);
	}

	#readStatement(): void {
		const scanner = this.#scanner;
		const keyword = scanner.take(
			/(subgraph|end|direction|style|classDef|class|linkStyle|click|accTitle|accDescr)(?=[\s;:{]|$)/y,
		);
		switch (keyword?.[1]) {
			case 'subgraph':
				this.#openGroup(scanner.takeStatement());
				break;
			case 'end':
				if (this.#open.length === 0) throw new MermaidSyntaxError('An end without a subgraph');
				this.#closeGroup();
				break;
			case 'direction':
				scanner.takeStatement();
				if (this.#open.length > 0) {
					this.warnings.add('Directions given to a single subgraph were left out.');
				}
				break;
			case 'style':
				this.#readStyle(scanner.takeStatement());
				break;
			case 'classDef':
				this.#readClassDef(scanner.takeStatement());
				break;
			case 'class':
				this.#readClass(scanner.takeStatement());
				break;
			case 'linkStyle':
				this.#readLinkStyle(scanner.takeStatement());
				break;
			case 'click':
				this.#readClick(scanner.takeStatement());
				break;
			case 'accTitle':
			case 'accDescr':
				if (!scanner.take(/[ \t]*\{/y) || !scanner.skipPast('}')) scanner.takeStatement();
				break;
			default:
				this.#readChain();
		}
	}

	// Subgraphs

	#openGroup(source: string): void {
		if (this.#open.length >= mostDepth) {
			throw new ConversionError(
				`Subgraphs are nested more than ${mostDepth} deep`,
				'MERMAID_TOO_LARGE',
				`Subgraphs in this Mermaid diagram are nested more than ${mostDepth} deep, which is too deep to read.`,
			);
		}
		const [, className = ''] = /:::([\w-]+)$/.exec(source) ?? [];
		const heading = className ? source.slice(0, -className.length - 3).trim() : source;
		const [, plainId] = heading.endsWith(']') ? (/^([^\s["]+)\s*\[/.exec(heading) ?? []) : [];
		const title = readMermaidText(
			plainId === undefined ? heading : heading.slice(heading.indexOf('[') + 1, -1),
		);
		const isId = /^[^\s"]+$/.test(heading);
		const wanted = plainId ?? (isId ? heading : `group-${this.#graph.groups.size + 1}`);
		let id = wanted;
		for (let copy = 2; this.#graph.groups.has(id); copy += 1) id = `${wanted}-${copy}`;
		if (this.#graph.groups.size >= this.limits.nodes) this.#refuse();
		const group: FlowGroup = {
			id,
			title,
			classes: className ? [className] : [],
			style: new Map(),
			parentId: this.#open.at(-1)?.id ?? null,
			mentions: new Set(),
		};
		this.#graph.groups.set(id, group);
		this.#open.push(group);
	}

	/** A shape belongs to the first subgraph to close that mentions it, as in Mermaid itself. */
	#closeGroup(): void {
		const group = this.#open.pop();
		if (!group) return;
		for (const id of group.mentions) {
			const node = this.#graph.nodes.get(id);
			if (node && node.parentId === null) node.parentId = group.id;
		}
	}

	// Shapes and lines

	#readChain(): void {
		let from = this.#readNodes();
		for (;;) {
			const link = this.#readLink();
			if (!link) return;
			const to = this.#readNodes();
			for (const source of from) {
				for (const target of to) this.#addEdge(source, target, link);
			}
			from = to;
		}
	}

	#addEdge(from: string, to: string, link: FlowLink): void {
		if (this.#graph.edges.length >= this.limits.edges) this.#refuse();
		const { id, ...rest } = link;
		const edge: FlowEdge = { ...rest, id: id ?? '', from, to, style: new Map() };
		this.#graph.edges.push(edge);
		if (id !== null) this.#edgesById.set(id, edge);
	}

	#readNodes(): string[] {
		const ids = [this.#readNode()];
		while (this.#scanner.take(/\s*&\s*/y)) ids.push(this.#readNode());
		return ids;
	}

	#readNode(): string {
		const scanner = this.#scanner;
		const [id] = scanner.take(idPattern) ?? [];
		if (!id) throw new MermaidSyntaxError('A shape was expected');
		const node = this.#nodeWithId(id);
		if (scanner.take(/@\{/y)) this.#readAttributes(id, node);
		else this.#readBrackets(node);
		for (;;) {
			const [, name] = scanner.take(/:::([\w-]+)/y) ?? [];
			if (!name) return id;
			addClasses(node.classes, name);
		}
	}

	#nodeWithId(id: string): FlowNode {
		for (const group of this.#open) group.mentions.add(id);
		let node = this.#graph.nodes.get(id);
		if (node) return node;
		if (this.#graph.nodes.size >= this.limits.nodes) this.#refuse();
		node = {
			id,
			label: null,
			shapeId: null,
			isSmall: false,
			isPlain: true,
			iconName: null,
			classes: [],
			style: new Map(),
			link: null,
			parentId: null,
		};
		this.#graph.nodes.set(id, node);
		this.#fresh.push(id);
		return node;
	}

	#refuse(): never {
		throw new ConversionError(
			'The Mermaid diagram is too large',
			'MERMAID_TOO_LARGE',
			`A page can hold up to ${this.limits.nodes} shapes and ${this.limits.edges} lines. This diagram has more.`,
		);
	}

	#readBrackets(node: FlowNode): void {
		const scanner = this.#scanner;
		const start = scanner.position;
		scanner.skipSpaces();
		const afterSpaces = scanner.position;
		for (const { open, closers } of BracketShapes) {
			if (!scanner.startsWith(open)) continue;
			// `A > B` is a slip, not a flag shape.
			if (open === '>' && afterSpaces > start) continue;
			let best: { text: string; shapeId: string; end: number } | null = null;
			for (const [closer, shapeId] of closers) {
				scanner.returnTo(afterSpaces + open.length);
				const text = scanner.takeUntil(closer);
				if (text !== null && (!best || scanner.position < best.end)) {
					best = { text, shapeId, end: scanner.position };
				}
			}
			if (!best) continue;
			scanner.returnTo(best.end);
			node.label = readMermaidText(best.text);
			node.shapeId = best.shapeId;
			node.isSmall = false;
			node.isPlain = ['[', '(', '([', '[(', '[['].includes(open);
			return;
		}
		scanner.returnTo(afterSpaces);
		if (/[[({]/.test(this.source[afterSpaces] ?? '')) {
			throw new MermaidSyntaxError('A bracket is never closed');
		}
		scanner.returnTo(start);
	}

	/** `id@{ shape: diamond, label: "Really?" }`, or the same for a line that has an id. */
	#readAttributes(id: string, node: FlowNode): void {
		const attributes = new Map<string, string>();
		const scanner = this.#scanner;
		while (!scanner.take(/[\s,]*\}/y)) {
			const [, name = '', quoted, single, bare] =
				scanner.take(/[\s,]*([\w-]+)\s*:\s*(?:"([^"]*)"|'([^']*)'|([^,}\n"']*))/y) ?? [];
			if (!name) throw new MermaidSyntaxError('Attributes that cannot be read');
			attributes.set(name.toLowerCase(), (quoted ?? single ?? bare ?? '').trim());
		}
		if (this.#edgesById.has(id)) {
			// Animation and the like, which mean nothing here. The id is not a shape after all.
			this.#graph.nodes.delete(id);
			return;
		}
		const label = attributes.get('label') ?? attributes.get('title');
		if (label !== undefined) node.label = readMermaidText(label);
		const shapeName = attributes.get('shape');
		if (shapeName) {
			const shapeId = findNamedShape(shapeName);
			if (!shapeId) this.warnings.addUnknownShape(shapeName);
			node.shapeId = shapeId ?? 'general.rectangle';
			node.isSmall = isSmallCircle(shapeName);
			node.isPlain = ['general.rectangle', 'general.rounded'].includes(node.shapeId);
		}
		node.iconName = attributes.get('icon') ?? node.iconName;
	}

	#readLink(): FlowLink | null {
		const scanner = this.#scanner;
		const start = scanner.position;
		scanner.skipSpaces();
		// A line may go on below, but only where it cannot be the start of another statement.
		scanner.take(/\s+(?=<?(?:--|==|-\.|~~~))/y);
		const [, id = null] = scanner.take(/([\w-]+)@(?=[xo<]?(?:--|==|-\.|~~~))/y) ?? [];
		for (const [pattern, line] of fullLinks) {
			const match = scanner.take(pattern);
			if (!match) continue;
			scanner.take(/\s*/y);
			const text = scanner.take(/\|/y) ? scanner.takeUntil('|') : undefined;
			if (text === null) throw new MermaidSyntaxError('Text on a line is never closed');
			scanner.take(/\s*/y);
			return makeLink(id, line, match[0], match[0], text);
		}
		for (const [open, close, line] of openLinks) {
			const match = scanner.take(open);
			if (!match) continue;
			const from = scanner.position;
			const [text, end] = this.#textBefore(close, from);
			scanner.returnTo(from + text.length + end.length);
			scanner.take(/\s*/y);
			return makeLink(id, line, match[0], end, text);
		}
		if (id !== null) throw new MermaidSyntaxError('An id without a line');
		scanner.returnTo(start);
		return null;
	}

	/** The text in `-- text -->` and the end of the line after it, on the same line of source. */
	#textBefore(close: RegExp, from: number): [text: string, end: string] {
		const lineEnd = this.source.indexOf('\n', from);
		const rest = this.source.slice(from, lineEnd === -1 ? undefined : lineEnd);
		const quoted = /^\s*"[^"]*"/.exec(rest);
		close.lastIndex = quoted?.[0].length ?? 0;
		const match = close.exec(rest);
		if (!match) throw new MermaidSyntaxError('A line without an end');
		return [rest.slice(0, match.index), match[0]];
	}

	// Looks

	#targets(names: string): Iterable<FlowNode | FlowGroup> {
		const targets = new Set<FlowNode | FlowGroup>();
		for (const name of names.split(',')) {
			const target = this.#graph.groups.get(name.trim()) ?? this.#graph.nodes.get(name.trim());
			if (target) targets.add(target);
		}
		return targets;
	}

	#readStyle(source: string): void {
		const [, names = '', rules = ''] =
			/^([^\s,]+(?:\s*,\s*[^\s,]+)*)\s+(\S[\s\S]*)$/.exec(source) ?? [];
		const parsed = parseMermaidStyle(rules);
		for (const { style } of this.#targets(names)) {
			for (const [name, value] of parsed) style.set(name, value);
		}
	}

	#readClassDef(source: string): void {
		const [, names = '', rules = ''] = /^(\S+)\s+(\S[\s\S]*)$/.exec(source) ?? [];
		const parsed = parseMermaidStyle(rules);
		for (const name of names.split(',').filter(Boolean)) this.#graph.classDefs.set(name, parsed);
	}

	#readClass(source: string): void {
		const [, names = '', className = ''] = /^([\s\S]*\S)\s+(\S+)$/.exec(source) ?? [];
		for (const { classes } of this.#targets(names)) {
			addClasses(classes, className);
		}
	}

	#readLinkStyle(source: string): void {
		const [, which = '', rules = ''] =
			/^(default|\d+(?:\s*,\s*\d+)*)\s+(?:interpolate\s+\w+\s*)?([\s\S]*)$/.exec(source) ?? [];
		const parsed = parseMermaidStyle(rules);
		if (which === 'default') {
			for (const [name, value] of parsed) this.#everyLink.set(name, value);
			return;
		}
		for (const index of new Set(which.split(',').map(Number))) {
			for (const [name, value] of parsed) this.#graph.edges[index]?.style.set(name, value);
		}
	}

	#readClick(source: string): void {
		const [, id = '', address = ''] = /^(\S+)\s+(?:href\s+)?"([^"]*)"/.exec(source) ?? [];
		const node = this.#graph.nodes.get(id);
		const link = LinkSchema.safeParse(address);
		if (node && link.success) node.link = link.data;
		else this.warnings.add('Clicks that run code or lead to a relative address were left out.');
	}
}

function makeLink(
	id: string | null,
	line: FlowEdge['line'],
	start: string,
	end: string,
	text: string | undefined,
): FlowLink {
	const label = text === undefined ? null : readMermaidText(text);
	return {
		id,
		line,
		label: label && label.text !== '' ? label : null,
		startMarker: startMarkers[start[0] ?? ''] ?? 'none',
		endMarker: endMarkers[end.at(-1) ?? ''] ?? 'none',
	};
}
