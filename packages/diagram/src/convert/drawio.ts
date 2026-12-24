import { createDocument, createPage } from '../model/create.ts';
import { type ChartDocument, ChartDocumentSchema, Limits, type Page } from '../model/schema.ts';
import { ConversionError } from './ConversionError.ts';
import { DrawioEdgeReader, type RoutingBudget } from './drawioEdges.ts';
import { type DrawioPage, readDrawioFile } from './drawioFile.ts';
import { DrawioNodeReader } from './drawioNodes.ts';
import { IdPool } from './ids.ts';
import { Warnings } from './warnings.ts';

export interface DrawioResult {
	document: ChartDocument;
	/** The shapes keep the places they had. */
	needsLayout: false;
	/** What could not be carried across, in plain English. */
	warnings: string[];
}

function readPage(source: DrawioPage, warnings: Warnings, budget: RoutingBudget): Page {
	const ids = new IdPool();
	const imported = new DrawioNodeReader(source.cells, ids, warnings).read();
	checkSize(source.name, imported.nodes.length, imported.edgeCells.length);
	const { nodes, edges } = new DrawioEdgeReader(imported, ids, warnings, budget).read();
	checkSize(source.name, nodes.length, edges.length);
	return createPage({
		name: source.name.slice(0, 100).trim() || 'Page',
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	});
}

function checkSize(name: string, nodes: number, edges: number): void {
	if (nodes <= Limits.nodesPerPage && edges <= Limits.edgesPerPage) return;
	throw new ConversionError(
		`Page ${JSON.stringify(name)} has ${nodes} shapes and ${edges} lines`,
		'DRAWIO_TOO_LARGE',
		`A page can hold up to ${Limits.nodesPerPage} shapes and ${Limits.edgesPerPage} lines. A page in this file has more.`,
	);
}

/** Reads a draw.io file, packed or not. */
export function fromDrawio(xml: string): DrawioResult {
	const sources = readDrawioFile(xml);
	if (sources.every((page) => page.cells.every((cell) => cell.kind === 'layer'))) {
		throw new ConversionError(
			'No page has a shape or a line',
			'DRAWIO_EMPTY',
			'There is nothing in this draw.io file.',
		);
	}
	const warnings = new Warnings();
	const budget = { lines: 1_000 };
	const document = createDocument(sources.map((page) => readPage(page, warnings, budget)));
	const checked = ChartDocumentSchema.safeParse(document);
	if (!checked.success) {
		throw new ConversionError(
			`The result is not a valid chart: ${checked.error.issues[0]?.message ?? 'unknown'}`,
			'DRAWIO_INVALID',
			'Something in this draw.io file could not be read.',
		);
	}
	return { document: checked.data, needsLayout: false, warnings: warnings.list() };
}
