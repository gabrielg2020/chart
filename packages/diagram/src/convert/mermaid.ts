import { isContainerShape } from '@chart/catalogue';
import { newNodeSizeForText } from '../geometry/textFit.ts';
import {
	createDocument,
	createEdge,
	createNode,
	createPage,
	nodeEndpoint,
} from '../model/create.ts';
import {
	type ChartDocument,
	ChartDocumentSchema,
	type ChartEdge,
	type ChartNode,
	type Id,
	Limits,
	type Page,
} from '../model/schema.ts';
import { ConversionError } from './ConversionError.ts';
import { IdPool } from './ids.ts';
import { type ErEntity, type ErGraph, ErReader } from './mermaidEr.ts';
import { type FlowGraph, type FlowGroup, type FlowNode, FlowReader } from './mermaidFlow.ts';
import {
	type Cloud,
	findContainerByTitle,
	findServiceForNode,
	findShapeByClass,
} from './mermaidShapes.ts';
import { type MermaidStyle, readEdgeStyle, readNodeStyle } from './mermaidStyle.ts';
import { Warnings } from './warnings.ts';

export type MermaidDirection = 'right' | 'down' | 'left' | 'up';

export interface MermaidResult {
	document: ChartDocument;
	/** Mermaid does not say where anything goes, so the page still has to be arranged. */
	needsLayout: true;
	/** Which way the source says the diagram flows. */
	direction: MermaidDirection;
	/** What could not be carried across, in plain English. */
	warnings: string[];
}

interface MermaidSource {
	title: string;
	/** The first line, which says what kind of diagram it is. */
	heading: string;
	/** Everything after that word, with empty lines kept so that line numbers stay right. */
	body: string;
}

const mostCharacters = 1_000_000;
const smallCircleSize = 28;

const directions: Record<string, MermaidDirection> = {
	LR: 'right',
	RL: 'left',
	BT: 'up',
	TB: 'down',
	TD: 'down',
	'>': 'right',
	'<': 'left',
	'^': 'up',
	v: 'down',
};

const otherDiagrams: readonly [heading: RegExp, name: string][] = [
	[/^sequenceDiagram/, 'a sequence diagram'],
	[/^classDiagram/, 'a class diagram'],
	[/^stateDiagram/, 'a state diagram'],
	[/^gantt/, 'a Gantt chart'],
	[/^pie/, 'a pie chart'],
	[/^journey/, 'a user journey'],
	[/^gitGraph/, 'a Git graph'],
	[/^mindmap/, 'a mind map'],
	[/^timeline/, 'a timeline'],
	[/^quadrantChart/, 'a quadrant chart'],
	[/^xychart/, 'an XY chart'],
	[/^sankey/, 'a Sankey diagram'],
	[/^block/, 'a block diagram'],
	[/^architecture/, 'an architecture diagram'],
	[/^packet/, 'a packet diagram'],
	[/^kanban/, 'a kanban board'],
	[/^requirement/, 'a requirement diagram'],
	[/^C4/, 'a C4 diagram'],
	[/^(?:zenuml|radar|treemap)/, 'another kind of diagram'],
];

/** Reads a Mermaid flowchart or entity relationship diagram. */
export function fromMermaid(source: string): MermaidResult {
	if (source.length > mostCharacters) {
		throw new ConversionError(
			`The source has ${source.length} characters`,
			'MERMAID_TOO_LARGE',
			'This Mermaid diagram is too large.',
		);
	}
	const { title, heading, body } = readSource(source);
	const warnings = new Warnings();
	const limits = { nodes: Limits.nodesPerPage, edges: Limits.edgesPerPage };
	let page: Omit<Page, 'id' | 'name'>;
	let direction: MermaidDirection = 'down';
	const [, flowchart, flow = 'TB'] =
		/^(graph|flowchart)(?:-elk)?(?:\s+(TB|TD|BT|RL|LR|[<>^v])(?![\w-]))?/.exec(heading) ?? [];
	if (flowchart) {
		direction = directions[flow] ?? 'down';
		page = new FlowPageBuilder(new FlowReader(body, limits, warnings).read()).build();
	} else if (/^erDiagram\b/.test(heading)) {
		const [, written = 'TB'] = /^[ \t]*direction[ \t]+(TB|TD|BT|RL|LR)[ \t]*$/m.exec(body) ?? [];
		direction = directions[written] ?? 'down';
		page = buildErPage(new ErReader(body, limits, warnings).read());
	} else {
		throw unsupported(heading);
	}
	const document = createDocument([
		createPage({ name: title.slice(0, 100).trim() || 'Page 1', ...page }),
	]);
	const checked = ChartDocumentSchema.safeParse(document);
	if (!checked.success) {
		throw new ConversionError(
			`The result is not a valid chart: ${checked.error.issues[0]?.message ?? 'unknown'}`,
			'MERMAID_INVALID',
			'Something in this Mermaid diagram could not be read.',
		);
	}
	return { document: checked.data, needsLayout: true, direction, warnings: warnings.list() };
}

function unsupported(heading: string): ConversionError {
	const supported = 'Only flowcharts and entity relationship diagrams can be read.';
	const [, name] = otherDiagrams.find(([pattern]) => pattern.test(heading)) ?? [];
	if (name) {
		return new ConversionError(
			`Unsupported diagram: ${heading.slice(0, 60)}`,
			'MERMAID_UNSUPPORTED',
			`This is ${name}. ${supported}`,
		);
	}
	return new ConversionError(
		`Unknown first line: ${heading.slice(0, 60)}`,
		'MERMAID_INVALID',
		`This does not look like Mermaid. Start with a line such as "flowchart LR". ${supported}`,
	);
}

/** Blanks out part of the source without moving the lines after it. */
function blank(text: string): string {
	return text.replace(/[^\n]+/g, '');
}

function readSource(source: string): MermaidSource {
	let text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
	const fence = /^[ \t]*(```|~~~)[ \t]*mermaid\b[^\n]*\n/m.exec(text);
	if (fence) {
		const start = fence.index + fence[0].length;
		const end = text.indexOf(`\n${fence[1]}`, start - 1);
		text = blank(text.slice(0, start)) + text.slice(start, end === -1 ? undefined : end);
	}
	let title = '';
	const frontMatter = /^\s*---[ \t]*\n/.exec(text);
	if (frontMatter) {
		const start = frontMatter[0].length;
		const end = text.indexOf('\n---', start - 1);
		if (end !== -1) {
			const [, written = ''] = /^title:[ \t]*(\S[^\n]*)$/m.exec(text.slice(start, end)) ?? [];
			title = written.replace(/^(["'])([^\n]*)\1\s*$/, '$2');
			text = blank(text.slice(0, end + 4)) + text.slice(end + 4);
		}
	}
	text = withoutDirectives(text);
	const [before = '', heading = ''] =
		/^(?:\s|%%[^\n]*(?:\n|$))*([^\s;{}[\]"][^\n;]*)?/.exec(text) ?? [];
	const word = /^[\w-]+(?:[ \t]+(?:TB|TD|BT|RL|LR|[<>^v])(?![\w-]))?/.exec(heading)?.[0] ?? '';
	const bodyStart = before.length - heading.length + word.length;
	return { title, heading, body: blank(text.slice(0, bodyStart)) + text.slice(bodyStart) };
}

/** Takes out `%%{init: ...}%%`, which only sets colours and fonts. */
function withoutDirectives(text: string): string {
	const parts: string[] = [];
	let position = 0;
	for (;;) {
		const start = text.indexOf('%%{', position);
		const end = start === -1 ? -1 : text.indexOf('}%%', start);
		if (end === -1) return parts.join('') + text.slice(position);
		parts.push(text.slice(position, start), blank(text.slice(start, end + 3)));
		position = end + 3;
	}
}

function gatherStyle(
	classes: readonly string[],
	classDefs: ReadonlyMap<string, MermaidStyle>,
	own: MermaidStyle,
): MermaidStyle {
	const layers = ['default', ...classes].flatMap((name) => classDefs.get(name) ?? []);
	return new Map([...layers, own].flatMap((layer) => [...layer]));
}

function fitted(node: ChartNode): ChartNode {
	return { ...node, ...newNodeSizeForText(node) };
}

class FlowPageBuilder {
	readonly #ids = new IdPool();
	readonly #nodes: Record<Id, ChartNode> = {};
	/** Ids on the page by the names used in the source. */
	readonly #nodeIds = new Map<string, Id>();
	readonly #cloud: Cloud | null;

	constructor(private readonly graph: FlowGraph) {
		this.#cloud = this.#findCloud();
	}

	build(): Omit<Page, 'id' | 'name'> {
		const { groups, nodes } = this.graph;
		for (const id of groups.keys()) this.#nodeIds.set(id, this.#ids.take(id));
		for (const id of nodes.keys()) {
			if (!groups.has(id)) this.#nodeIds.set(id, this.#ids.take(id));
		}
		for (const group of groups.values()) this.#put(this.#container(group));
		for (const node of nodes.values()) {
			if (!groups.has(node.id)) this.#put(this.#shape(node));
		}
		return { nodes: this.#nodes, edges: this.#edges() };
	}

	#put(node: ChartNode): void {
		node.z = Object.keys(this.#nodes).length;
		this.#nodes[node.id] = node;
	}

	#idOf(name: string | null): Id | null {
		return name === null ? null : (this.#nodeIds.get(name) ?? null);
	}

	/** The one cloud that this diagram is about, if there is one. It settles names both use. */
	#findCloud(): Cloud | null {
		const clouds = new Set<string>();
		for (const group of this.graph.groups.values()) {
			const shapeId = findContainerByTitle(group.title.text, null);
			if (shapeId) clouds.add(shapeId.split('.')[0] as string);
		}
		for (const node of this.graph.nodes.values()) {
			const shape = this.#classShape(node.classes) ?? this.#service(node, null);
			if (shape?.provider === 'aws' || shape?.provider === 'gcp') clouds.add(shape.provider);
		}
		return clouds.size === 1 ? ([...clouds][0] as Cloud) : null;
	}

	#service(node: FlowNode, cloud: Cloud | null): ReturnType<typeof findServiceForNode> {
		return node.isPlain ? findServiceForNode(node.id, node.label?.text ?? '', cloud) : undefined;
	}

	#classShape(classes: readonly string[]): ReturnType<typeof findShapeByClass> {
		return classes
			.filter((name) => !this.graph.classDefs.has(name))
			.map(findShapeByClass)
			.find((shape) => shape !== undefined);
	}

	#container(group: FlowGroup): ChartNode {
		const byClass = this.#classShape(group.classes);
		const shapeId =
			byClass?.kind === 'container'
				? byClass.id
				: (findContainerByTitle(group.title.text, this.#cloud) ?? 'general.container');
		const style = readNodeStyle(gatherStyle(group.classes, this.graph.classDefs, group.style));
		return createNode({
			id: this.#idOf(group.id) as Id,
			shape: shapeId,
			text: group.title.text.slice(0, Limits.textLength),
			parentId: this.#idOf(group.parentId),
			style,
		});
	}

	#shape(node: FlowNode): ChartNode {
		const byClass = this.#classShape(node.classes);
		const byIcon = node.iconName?.replace(/^[\w-]+:/, '').replace(/[-_]/g, ' ');
		const service =
			(byIcon && findServiceForNode('', byIcon, this.#cloud)) || this.#service(node, this.#cloud);
		const wanted = byClass?.id ?? service?.id ?? node.shapeId ?? 'general.rectangle';
		const shapeId = isContainerShape(wanted) ? 'general.rectangle' : wanted;
		const label = node.label ?? { text: node.id, bold: false, italic: false };
		const created = createNode({
			id: this.#idOf(node.id) as Id,
			shape: shapeId,
			text: label.text.slice(0, Limits.textLength),
			parentId: this.#idOf(node.parentId),
			link: node.link,
			style: {
				...(label.bold ? { bold: true } : {}),
				...(label.italic ? { italic: true } : {}),
				...readNodeStyle(gatherStyle(node.classes, this.graph.classDefs, node.style)),
			},
		});
		if (node.isSmall) {
			return { ...created, width: smallCircleSize, height: smallCircleSize, text: '' };
		}
		const sized = fitted(created);
		if (sized.shape !== 'general.ellipse') return sized;
		const side = Math.max(sized.height, Math.min(sized.width, sized.height * 1.4));
		const round = fitted({ ...sized, width: side, height: side });
		const longest = Math.max(round.width, round.height);
		return { ...round, width: longest, height: longest };
	}

	#edges(): Record<Id, ChartEdge> {
		const edges: Record<Id, ChartEdge> = {};
		for (const [index, edge] of this.graph.edges.entries()) {
			const [from, to] = [this.#idOf(edge.from), this.#idOf(edge.to)];
			// An invisible line only nudges Mermaid's own arrangement.
			if (from === null || to === null || edge.line === 'invisible') continue;
			const id = this.#ids.take(edge.id);
			edges[id] = createEdge({
				id,
				source: nodeEndpoint(from),
				target: nodeEndpoint(to),
				text: (edge.label?.text ?? '').slice(0, Limits.textLength),
				startMarker: edge.startMarker,
				endMarker: edge.endMarker,
				z: index,
				style: {
					...(edge.line === 'dotted' ? { strokeStyle: 'dashed' } : {}),
					...(edge.line === 'thick' ? { strokeWidth: 3 } : {}),
					...(edge.label?.bold ? { bold: true } : {}),
					...(edge.label?.italic ? { italic: true } : {}),
					...readEdgeStyle(edge.style),
				},
			});
		}
		return edges;
	}
}

function buildErPage({ entities, relations, classDefs }: ErGraph): Omit<Page, 'id' | 'name'> {
	const ids = new IdPool();
	const nodeIds = new Map([...entities.keys()].map((name) => [name, ids.take(name)]));
	const toTable = (entity: ErEntity, index: number): ChartNode =>
		fitted(
			createNode({
				id: nodeIds.get(entity.name) as Id,
				shape: 'general.table',
				text: [(entity.title ?? entity.name).replaceAll('\n', ' '), ...entity.rows]
					.join('\n')
					.slice(0, Limits.textLength),
				notes: entity.comments.join('\n').slice(0, Limits.notesLength),
				height: 40,
				z: index,
				style: readNodeStyle(gatherStyle(entity.classes, classDefs, entity.style)),
			}),
		);
	const nodes = [...entities.values()].map(toTable);
	const edges = relations.map((relation, index) =>
		createEdge({
			id: ids.take(''),
			source: nodeEndpoint(nodeIds.get(relation.from) as Id),
			target: nodeEndpoint(nodeIds.get(relation.to) as Id),
			text: relation.text.slice(0, Limits.textLength),
			startMarker: relation.startMarker,
			endMarker: relation.endMarker,
			z: index,
			style: relation.isDashed ? { strokeStyle: 'dashed' } : {},
		}),
	);
	return {
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	};
}
