import {
	type ChartDocument,
	type ChartNode,
	type Endpoint,
	type Id,
	Limits,
	type Page,
} from '@chart/diagram';
import { InvalidRequestError } from '../utils/errors.ts';

export function countElements(document: ChartDocument): { nodeCount: number; edgeCount: number } {
	let nodeCount = 0;
	let edgeCount = 0;
	for (const page of document.pages) {
		nodeCount += Object.keys(page.nodes).length;
		edgeCount += Object.keys(page.edges).length;
	}
	return { nodeCount, edgeCount };
}

function refuseTooLarge(detail: string, userMessage: string): never {
	throw new InvalidRequestError(detail, userMessage, 'CHART_TOO_LARGE');
}

function refuseUnsound(detail: string): never {
	throw new InvalidRequestError(
		detail,
		'That chart does not hold together, so it was not saved.',
		'INVALID_DOCUMENT',
	);
}

function checkNode(page: Page, id: Id, node: ChartNode): void {
	if (node.id !== id) refuseUnsound(`Shape ${node.id} is filed under ${id}`);
	// An id such as `constructor` passes an `in` check on any object without being there.
	if (node.parentId !== null && !Object.hasOwn(page.nodes, node.parentId)) {
		refuseUnsound(`Shape ${id} is inside ${node.parentId}, which does not exist`);
	}
	if (Object.keys(node.properties).length > Limits.properties) {
		refuseTooLarge(
			`Shape ${id} has over ${Limits.properties} properties`,
			`A shape can have at most ${Limits.properties} properties.`,
		);
	}
}

function checkEndpoint(page: Page, edgeId: Id, endpoint: Endpoint): void {
	if (endpoint.type === 'node' && !Object.hasOwn(page.nodes, endpoint.nodeId)) {
		refuseUnsound(`Line ${edgeId} joins ${endpoint.nodeId}, which does not exist`);
	}
}

function checkPage(page: Page, before: Page | undefined): void {
	const nodes = Object.entries(page.nodes);
	const edges = Object.entries(page.edges);
	if (nodes.length > Limits.nodesPerPage) {
		refuseTooLarge(
			`Page ${page.id} would have ${nodes.length} shapes`,
			`A page can hold at most ${Limits.nodesPerPage.toLocaleString('en-GB')} shapes.`,
		);
	}
	if (edges.length > Limits.edgesPerPage) {
		refuseTooLarge(
			`Page ${page.id} would have ${edges.length} lines`,
			`A page can hold at most ${Limits.edgesPerPage.toLocaleString('en-GB')} lines.`,
		);
	}
	for (const [id, node] of nodes) {
		if (before?.nodes[id] !== node) checkNode(page, id, node);
	}
	for (const [id, edge] of edges) {
		if (before?.edges[id] === edge) continue;
		if (edge.id !== id) refuseUnsound(`Line ${edge.id} is filed under ${id}`);
		checkEndpoint(page, id, edge.source);
		checkEndpoint(page, id, edge.target);
	}
}

/**
 * What the schemas cannot see: how the parts of a chart fit together, and its size once a change
 * has gone in. Parts that are the same objects as in `before` were checked when they arrived.
 */
export function checkDocument(document: ChartDocument, before?: ChartDocument): void {
	if (document.pages.length > Limits.pages) {
		refuseTooLarge(
			`Chart would have ${document.pages.length} pages`,
			`A chart can have at most ${Limits.pages} pages.`,
		);
	}
	const earlier = new Map(before?.pages.map((page) => [page.id, page]));
	const seen = new Set<Id>();
	for (const page of document.pages) {
		if (seen.has(page.id)) refuseUnsound(`Two pages share the id ${page.id}`);
		seen.add(page.id);
		if (earlier.get(page.id) !== page) checkPage(page, earlier.get(page.id));
	}
}
