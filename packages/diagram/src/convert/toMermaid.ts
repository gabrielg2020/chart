import { getShape } from '@chart/catalogue';
import { rectCentre } from '../geometry/rect.ts';
import type { ChartEdge, ChartNode, Colour, Id, Marker, Page } from '../model/schema.ts';
import { PaletteSwatches } from '../render/colours.ts';
import { type Cloud, findContainerByTitle, findServiceForNode } from './mermaidShapes.ts';

/** Shapes that Mermaid draws too. The rest are boxes with the shape's name as their class. */
const brackets: ReadonlyMap<string, readonly [open: string, close: string]> = new Map([
	['general.rectangle', ['[', ']']],
	['general.process', ['[', ']']],
	['general.rounded', ['(', ')']],
	['general.terminator', ['([', '])']],
	['general.subprocess', ['[[', ']]']],
	['general.database', ['[(', ')]']],
	['general.ellipse', ['((', '))']],
	['general.decision', ['{', '}']],
	['general.hexagon', ['{{', '}}']],
	['general.data', ['[/', '/]']],
	['general.manual-operation', ['[\\', '/]']],
]);
/** Drawn as the same bracket as another shape, so the class has to tell them apart. */
const lookAlikes: ReadonlySet<string> = new Set(['general.process']);

/** What `fromMermaid` may turn into an icon when the text names a service. */
const plainBoxes: ReadonlySet<string> = new Set([
	'general.rectangle',
	'general.rounded',
	'general.terminator',
	'general.subprocess',
	'general.database',
]);

const reserved: ReadonlySet<string> = new Set([
	'accdescr',
	'acctitle',
	'call',
	'class',
	'classdef',
	'click',
	'default',
	'direction',
	'end',
	'flowchart',
	'graph',
	'href',
	'interpolate',
	'linkstyle',
	'style',
	'subgraph',
]);
const generatedId = /^[0-9A-HJ-NP-Za-hjkmnp-z]{12}$/;
const plainId = /^[A-Za-z][A-Za-z0-9]*(?:[_-][A-Za-z0-9]+)*$/;
const thickLine = 3;
const dashes = { solid: undefined, dashed: '6 4', dotted: '2 3' } as const;

/** The page as a Mermaid flowchart that a person can read and `fromMermaid` can read back. */
export function toMermaid(page: Page): string {
	return new FlowWriter(page).write();
}

function escapeText(text: string): string {
	return text
		.replace(/[#\\"<>&`]/g, (character) => `#${character.charCodeAt(0)};`)
		.replace(/^([ \t]*\d+)\.(?=\s)/gm, '$1#46;')
		.replace(/^([ \t]*)([-*+])(?=\s)/gm, (_, space, mark) => `${space}#${mark.charCodeAt(0)};`)
		.replace(/\r?\n/g, '<br/>');
}

function className(shapeId: string): string {
	return shapeId.replaceAll('.', '-');
}

function toHex(colour: Colour | undefined, role: 'fill' | 'stroke' | 'text'): string | undefined {
	if (!colour || colour === 'default') return undefined;
	if (colour === 'none') return role === 'fill' ? 'none' : undefined;
	const swatch = Object.hasOwn(PaletteSwatches, colour)
		? PaletteSwatches[colour as keyof typeof PaletteSwatches]
		: undefined;
	return swatch ? swatch.light[role] : colour;
}

class FlowWriter {
	readonly #names = new Map<Id, string>();
	readonly #taken = new Set<string>();
	readonly #childrenByParent = new Map<Id | null, ChartNode[]>();
	readonly #cloud: Cloud | null;
	/** Lines about looks, kept together at the end where they are out of the way. */
	readonly #looks: string[] = [];

	constructor(private readonly page: Page) {
		const nodes = Object.values(page.nodes);
		const clouds = new Set(nodes.map((node) => getShape(node.shape).provider));
		this.#cloud =
			clouds.has('aws') === clouds.has('gcp') ? null : clouds.has('aws') ? 'aws' : 'gcp';
		for (const node of nodes) {
			const parentId =
				node.parentId !== null && Object.hasOwn(page.nodes, node.parentId) ? node.parentId : null;
			const siblings = this.#childrenByParent.get(parentId);
			if (siblings) siblings.push(node);
			else this.#childrenByParent.set(parentId, [node]);
		}
		for (const siblings of this.#childrenByParent.values()) {
			siblings.sort((a, b) => a.y - b.y || a.x - b.x);
		}
	}

	write(): string {
		const lines = [`flowchart ${this.#direction()}`, ...this.#contents(null, 1)];
		const edges = Object.values(this.page.edges);
		const written = edges.flatMap((edge) => this.#line(edge) ?? []);
		if (written.length > 0) lines.push('', ...written);
		if (this.#looks.length > 0) lines.push('', ...this.#looks);
		const left = edges.length - written.length;
		if (left > 0) {
			lines.push(
				'',
				`\t%% ${left} ${left === 1 ? 'line is' : 'lines are'} not tied to a shape at both ends`,
			);
		}
		return `${lines.join('\n')}\n`;
	}

	/** Whichever way most of the lines run. */
	#direction(): string {
		let across = 0;
		let down = 0;
		for (const { source, target } of Object.values(this.page.edges)) {
			if (source.type !== 'node' || target.type !== 'node') continue;
			const [from, to] = [this.page.nodes[source.nodeId], this.page.nodes[target.nodeId]];
			if (!from || !to) continue;
			const [start, end] = [rectCentre(from), rectCentre(to)];
			if (Math.abs(end.x - start.x) >= Math.abs(end.y - start.y))
				across += Math.sign(end.x - start.x);
			else down += Math.sign(end.y - start.y);
		}
		if (Math.abs(across) >= Math.abs(down)) return across < 0 ? 'RL' : 'LR';
		return down < 0 ? 'BT' : 'TD';
	}

	#nameOf(node: ChartNode): string {
		const known = this.#names.get(node.id);
		if (known) return known;
		const words =
			(node.text || getShape(node.shape).name)
				.slice(0, 60)
				.split('\n')[0]
				?.normalize('NFKD')
				.toLowerCase()
				.match(/[a-z0-9]+/g) ?? [];
		const isReadable = !generatedId.test(node.id) && plainId.test(node.id);
		const slug = words.slice(0, 4).join('_') || 'shape';
		let wanted = isReadable ? node.id : /^\d/.test(slug) ? `n_${slug}` : slug;
		if (reserved.has(wanted.toLowerCase())) wanted = `${wanted}_`;
		let name = wanted;
		for (let copy = 2; this.#taken.has(name); copy += 1) name = `${wanted}_${copy}`;
		this.#taken.add(name);
		this.#names.set(node.id, name);
		return name;
	}

	#contents(parentId: Id | null, depth: number): string[] {
		const indent = '\t'.repeat(depth);
		return (this.#childrenByParent.get(parentId) ?? []).flatMap((node) => {
			const shape = getShape(node.shape);
			const name = this.#nameOf(node);
			this.#noteLook(node, name);
			const isFrame = shape.kind === 'container' || this.#childrenByParent.has(node.id);
			if (!isFrame) return [`${indent}${name}${this.#box(node, name)}`];
			const isUsual =
				(findContainerByTitle(node.text, this.#cloud) ?? 'general.container') === node.shape;
			if (!isUsual && shape.kind === 'container') {
				this.#looks.push(`\tclass ${name} ${className(node.shape)}`);
			}
			return [
				`${indent}subgraph ${name}["${escapeText(node.text) || ' '}"]`,
				...this.#contents(node.id, depth + 1),
				`${indent}end`,
			];
		});
	}

	#box(node: ChartNode, name: string): string {
		const [open, close] = brackets.get(node.shape) ?? ['[', ']'];
		const isKnown = brackets.has(node.shape) && !lookAlikes.has(node.shape);
		// Without the class, a plain box named after a service would come back as its icon.
		const wouldChange =
			plainBoxes.has(node.shape) && findServiceForNode(name, node.text, this.#cloud) !== undefined;
		const suffix = isKnown && !wouldChange ? '' : `:::${className(node.shape)}`;
		return `${open}"${escapeText(node.text) || ' '}"${close}${suffix}`;
	}

	#noteLook({ style }: ChartNode, name: string): void {
		const rules = [
			['fill', toHex(style.fill, 'fill')],
			['stroke', toHex(style.stroke, 'stroke')],
			['color', toHex(style.textColour, 'text')],
			['stroke-dasharray', dashes[style.strokeStyle ?? 'solid']],
		].filter(([, value]) => value !== undefined);
		if (rules.length === 0) return;
		this.#looks.push(`\tstyle ${name} ${rules.map((rule) => rule.join(':')).join(',')}`);
	}

	#line(edge: ChartEdge): string | null {
		if (edge.source.type !== 'node' || edge.target.type !== 'node') return null;
		let [from, to] = [edge.source.nodeId, edge.target.nodeId].map((id) =>
			Object.hasOwn(this.page.nodes, id) ? this.#nameOf(this.page.nodes[id] as ChartNode) : null,
		);
		if (!from || !to) return null;
		let [start, end] = [markerSign(edge.startMarker), markerSign(edge.endMarker)];
		// Mermaid has no line with a mark at its start only, so that one is written the other way round.
		if (start && !end) {
			[from, to] = [to, from];
			[start, end] = ['', start];
		}
		if (start !== end) start = '';
		const text = edge.text.trim() === '' ? '' : `|"${escapeText(edge.text)}"|`;
		return `\t${from} ${start === '>' ? '<' : start}${lineBody(edge, end)}${text} ${to}`;
	}
}

function markerSign(marker: Marker): '' | '>' | 'o' | 'x' {
	if (marker === 'none') return '';
	if (/circle|diamond/.test(marker)) return 'o';
	return marker === 'one' ? 'x' : '>';
}

function lineBody({ style }: ChartEdge, end: string): string {
	if ((style.strokeWidth ?? 0) >= thickLine) return `==${end || '='}`;
	if (style.strokeStyle === 'dashed' || style.strokeStyle === 'dotted') return `-.-${end}`;
	return `--${end || '-'}`;
}
