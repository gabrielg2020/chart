import { Shapes } from '@chart/catalogue';
import {
	type ChartEdge,
	type ChartNode,
	type Colour,
	createEdge,
	createNode,
	createPage,
	type Endpoint,
	type Id,
	Markers,
	nodeEndpoint,
	type Page,
	PaletteNames,
	RoutingStyles,
	Sides,
	StrokeStyles,
	tidyPage,
} from '@chart/diagram';
import type { Random } from './Random.ts';

/** Text that has broken a parser, a measuring table or a line breaker somewhere before. */
const awkwardTexts = [
	'',
	' ',
	'\n\n\n',
	'W'.repeat(300),
	'word '.repeat(200),
	'\u0000',
	'\u{1F600}\u{1F468}\u200D\u{1F469}',
	// Half of a pair, which is not a character by itself.
	'\uD800',
	'مرحبا',
	'日本語テキスト',
	'\u202E abc',
	'e\u0301'.repeat(50),
	'a\tb\r\nc',
	'<b>&"\']]>-->',
	'Table\nid: int\n---\nname: text\n::x\n:\nurl: https://a.b:80/c',
];
const colours: Colour[] = [...PaletteNames, 'none', '#000000', '#ffffff', '#1a2b3c'];
const mostElements = 14;

/** Keeps some of the fields, because a missing one means something else than any value. */
function someOf<Fields extends object>(random: Random, fields: Fields): Partial<Fields> {
	const kept = Object.entries(fields).filter(() => random.chance(0.25));
	return Object.fromEntries(kept) as Partial<Fields>;
}

/** Fills one page with anything the schema allows, however unlikely that anybody would draw it. */
class PageFiller {
	/** Some pages also go to the very edges of what is allowed. */
	private readonly isExtreme: boolean;

	constructor(private readonly random: Random) {
		this.isExtreme = random.chance(0.3);
	}

	fill(): Page {
		const nodes = this.many((index) => this.node(`n${index}`));
		const ids = nodes.map((node) => node.id);
		for (const node of nodes) if (this.random.chance(0.4)) node.parentId = this.random.pick(ids);
		const edges = this.many((index) => this.edge(`e${index}`, ids));
		return tidyPage(
			createPage({
				nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
				edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
			}),
		);
	}

	private many<Item>(create: (index: number) => Item): Item[] {
		return Array.from({ length: this.random.whole(0, mostElements) }, (_, index) => create(index));
	}

	private node(id: Id): ChartNode {
		const { random } = this;
		return createNode({
			id,
			shape: random.chance(0.03) ? 'removed.shape' : random.pick(Shapes).id,
			x: this.coordinate(),
			y: this.coordinate(),
			width: this.size(),
			height: this.size(),
			text: this.text(),
			z: this.isExtreme ? random.pick([0, 1e9, -1e9, 0.5]) : random.whole(0, 5),
			style: someOf(random, {
				fill: random.pick(colours),
				cornerRadius: random.between(0, 200),
				align: random.pick(['left', 'centre', 'right'] as const),
				verticalAlign: random.pick(['top', 'middle', 'bottom'] as const),
				...this.sharedStyle(),
			}),
		});
	}

	private edge(id: Id, nodeIds: readonly Id[]): ChartEdge {
		const { random } = this;
		const bends = random.chance(0.3) ? random.whole(1, 4) : 0;
		return createEdge({
			id,
			source: this.endpoint(nodeIds),
			target: this.endpoint(nodeIds),
			routing: random.pick(RoutingStyles),
			waypoints: Array.from({ length: bends }, () => this.place()),
			text: this.text(),
			labelPosition: random.pick([null, null, 0, 1, 0.3]),
			startMarker: random.pick(Markers),
			endMarker: random.pick(Markers),
			style: someOf(random, this.sharedStyle()),
		});
	}

	private sharedStyle(): NonNullable<ChartEdge['style']> {
		const { random } = this;
		return {
			stroke: random.pick(colours),
			strokeWidth: random.between(0.5, 20),
			strokeStyle: random.pick(StrokeStyles),
			textColour: random.pick(colours),
			fontSize: random.between(6, 200),
			bold: random.chance(0.5),
			italic: random.chance(0.5),
			opacity: random.next(),
		};
	}

	private endpoint(nodeIds: readonly Id[]): Endpoint {
		const { random } = this;
		if (nodeIds.length === 0 || random.chance(0.2)) return { type: 'point', ...this.place() };
		const side = random.pick([...Sides, 'auto', 'auto'] as const);
		return nodeEndpoint(random.pick(nodeIds), side, random.pick([null, null, 0, 1, 0.3]));
	}

	private place(): { x: number; y: number } {
		return { x: this.coordinate(), y: this.coordinate() };
	}

	private coordinate(): number {
		const isAtEdge = this.isExtreme && this.random.chance(0.3);
		return isAtEdge ? this.random.pick([-1e6, 1e6, 0, 1e-7]) : this.random.between(-750, 750);
	}

	private size(): number {
		const isAtEdge = this.isExtreme && this.random.chance(0.4);
		return isAtEdge ? this.random.pick([1, 1.0001, 100_000]) : this.random.between(1, 400);
	}

	private text(): string {
		return this.random.chance(0.5) ? this.random.pick(awkwardTexts) : 'Name\nsecond line';
	}
}

export function randomPage(random: Random): Page {
	return new PageFiller(random).fill();
}
