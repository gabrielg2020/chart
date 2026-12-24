import {
	addEdge,
	addNode,
	alignNodes,
	type ChartDocument,
	copyElements,
	createEdge,
	createNode,
	createPage,
	dissolveContainers,
	distributeNodes,
	type Endpoint,
	fitContainer,
	groupNodes,
	type Id,
	moveElements,
	newId,
	nodeEndpoint,
	nodeRect,
	type Page,
	pasteElements,
	patchEdges,
	patchNodes,
	placeInContainers,
	removeElements,
	reorderElements,
	resizeNodes,
	setLocked,
	ungroupNodes,
	unionRects,
	withGroups,
} from '@chart/diagram';
import type { Random } from './Random.ts';

type PageEdit = (page: Page, ids: Id[]) => Page;

const shapes = [
	'general.container',
	'general.lane-horizontal',
	'general.rectangle',
	'general.person',
	'general.table',
	'aws.lambda',
	'aws.vpc',
];
/** Few enough to be quick, and enough for shapes to sit in, on and beside each other. */
const pageSize = { least: 4, most: 24 };
const mostPages = 6;

/** Everything the editor and the agents can do to a chart, picked by chance. */
export class RandomEdits {
	private readonly pageEdits: PageEdit[];

	/** The kept pages are only ever moved, so that others can count on what is in them. */
	constructor(
		private readonly random: Random,
		private readonly keptPages: readonly Id[] = [],
	) {
		this.pageEdits = [...this.placingEdits(), ...this.detailEdits()];
	}

	editPage(page: Page): Page {
		if (this.keptPages.includes(page.id)) return page;
		const count = Object.keys(page.nodes).length;
		const ids = this.someIds(page);
		if (count < pageSize.least) return this.addShape(page);
		if (count > pageSize.most) return removeElements(page, ids);
		return this.random.pick(this.pageEdits)(page, ids);
	}

	editSomePage(document: ChartDocument): ChartDocument {
		const chosen = this.random.pick(document.pages);
		const pages = document.pages.map((page) => (page === chosen ? this.editPage(page) : page));
		return { ...document, pages };
	}

	/** Adds, removes, renames, copies or moves a page. */
	editPages(document: ChartDocument): ChartDocument {
		const pages = [...document.pages];
		const at = this.random.whole(0, pages.length - 1);
		const page = pages[at] as Page;
		const isKept = this.keptPages.includes(page.id);
		const isFull = pages.length >= mostPages;
		const edits = [() => void pages.splice(this.random.whole(0, at), 0, ...pages.splice(at, 1))];
		if (!isFull) edits.push(() => void pages.splice(at, 0, createPage({ name: `New ${newId()}` })));
		if (!isKept) edits.push(() => void pages.splice(at, 1, { ...page, name: `Page ${newId()}` }));
		if (!isKept && !isFull) edits.push(() => void pages.splice(at, 0, { ...page, id: newId() }));
		if (!isKept && pages.length > this.keptPages.length + 1) {
			edits.push(() => void pages.splice(at, 1));
		}
		this.random.pick(edits)();
		return { ...document, pages };
	}

	someIds(page: Page): Id[] {
		const all = [...Object.keys(page.nodes), ...Object.keys(page.edges)];
		if (all.length === 0) return [];
		return Array.from({ length: this.random.whole(1, 4) }, () => this.random.pick(all));
	}

	private addShape(page: Page): Page {
		const size = { width: this.random.whole(10, 500), height: this.random.whole(10, 400) };
		const shape = this.random.pick(shapes);
		return addNode(page, createNode({ shape, ...this.random.point(400), ...size }));
	}

	private endpoint(page: Page): Endpoint {
		if (this.random.chance(0.2)) return { type: 'point', ...this.random.point(400) };
		const side = this.random.pick(['auto', 'top', 'left', 'right', 'bottom'] as const);
		const nodeId = this.random.pick([...Object.keys(page.nodes), 'gone']);
		return nodeEndpoint(nodeId, side, this.random.pick([null, null, 0.25]));
	}

	private addLine(page: Page): Page {
		const waypoints = this.random.chance(0.4) ? [this.random.point(400)] : [];
		const ends = { source: this.endpoint(page), target: this.endpoint(page) };
		return addEdge(page, createEdge({ ...ends, waypoints }));
	}

	private resize(page: Page, ids: Id[]): Page {
		const from = unionRects(ids.flatMap((id) => page.nodes[id] ?? []).map(nodeRect));
		if (!from) return page;
		const size = { width: this.random.between(10, 900), height: this.random.between(10, 900) };
		return resizeNodes(page, ids, from, { ...this.random.point(400), ...size });
	}

	private drag(page: Page, ids: Id[]): Page {
		const chosen = withGroups(page, ids);
		return placeInContainers(moveElements(page, chosen, this.random.point(200)), chosen);
	}

	private placingEdits(): PageEdit[] {
		const { random } = this;
		const sides = ['left', 'centre', 'right', 'top', 'middle', 'bottom'] as const;
		const levels = ['front', 'back', 'forward', 'backward'] as const;
		return [
			(page) => this.addShape(page),
			(page) => this.addLine(page),
			(page, ids) => this.drag(page, ids),
			(page, ids) => this.resize(page, ids),
			(page, ids) => moveElements(page, ids, random.point(200)),
			(page, ids) => alignNodes(page, ids, random.pick(sides)),
			(page, ids) => distributeNodes(page, ids, random.pick(['horizontal', 'vertical'])),
			(page, ids) => reorderElements(page, ids, random.pick(levels)),
			(page) => fitContainer(page, random.pick([...Object.keys(page.nodes), 'gone'])),
			placeInContainers,
			dissolveContainers,
			removeElements,
		];
	}

	private detailEdits(): PageEdit[] {
		const { random } = this;
		return [
			groupNodes,
			ungroupNodes,
			(page, ids) => setLocked(page, ids.slice(0, 1), true),
			(page, ids) => setLocked(page, ids, false),
			(page, ids) =>
				pasteElements(page, copyElements(page, ids), { offset: random.point(50) }).page,
			(page, ids) => patchNodes(page, ids, { text: `Text ${random.whole(0, 999)}` }),
			(page, ids) => patchEdges(page, ids, { text: `Line ${random.whole(0, 999)}` }),
			(page, ids) => patchNodes(page, ids, { parentId: random.pick([null, ...ids]) }),
			(page, ids) =>
				patchNodes(page, ids, {
					style: { fill: random.pick([null, 'red', 'blue']), bold: random.pick([null, true]) },
					properties: { [random.pick(['team', 'region'])]: random.pick([null, 'a', 'b']) },
				}),
			(page, ids) =>
				patchEdges(page, ids, {
					target: this.endpoint(page),
					style: { stroke: random.pick([null, 'green']) },
					labelPosition: random.pick([null, 0, 0.5]),
				}),
		];
	}
}
