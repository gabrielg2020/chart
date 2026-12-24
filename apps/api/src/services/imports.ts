import type { ImportFormat, LayoutDirection } from '@chart/contract';
import { type ChartDocument, ChartDocumentSchema, fromDrawio, fromMermaid } from '@chart/diagram';
import { z } from 'zod';
import { InvalidRequestError } from '../utils/errors.ts';
import { describeProblem } from '../utils/validation.ts';
import { layoutNewPage } from './layout.ts';

export interface ImportedDocument {
	document: ChartDocument;
	/** Anything that could not be carried across exactly, in plain English. */
	warnings: string[];
}

const LooksLikeChart = z.object({ version: z.number(), pages: z.array(z.unknown()) });

function readJson(content: string): ImportedDocument {
	let value: unknown;
	try {
		value = JSON.parse(content);
	} catch {
		value = null;
	}
	if (!LooksLikeChart.safeParse(value).success) {
		throw new InvalidRequestError(
			'The imported file is not an exported chart',
			'That file is not a chart saved from here as JSON.',
			'IMPORT_NOT_READABLE',
		);
	}
	const result = ChartDocumentSchema.safeParse(value);
	if (!result.success) {
		const problem = describeProblem(result.error);
		throw new InvalidRequestError(
			`Refused an imported chart: ${problem}`,
			`That chart file is damaged, or was changed by hand in a way that does not work. The first problem is ${problem}.`,
			'IMPORT_NOT_READABLE',
		);
	}
	return { document: result.data, warnings: [] };
}

/** Mermaid says what joins what but not where anything goes, so its pages are arranged here. */
async function readMermaid(
	source: string,
	readingWay: LayoutDirection | undefined,
): Promise<ImportedDocument> {
	const { document, warnings, ...own } = fromMermaid(source);
	const direction = readingWay ?? own.direction;
	const arranged = await Promise.all(
		document.pages.map((page) => layoutNewPage(page, { direction, spacing: 'normal' })),
	);
	return {
		document: { ...document, pages: arranged.map(({ page }) => page) },
		warnings: [...warnings, ...arranged.flatMap(({ warning }) => warning ?? [])],
	};
}

/** `direction` replaces the one that a Mermaid diagram asks for. */
export async function readImport(
	format: ImportFormat,
	content: string,
	direction?: LayoutDirection,
): Promise<ImportedDocument> {
	switch (format) {
		case 'json':
			return readJson(content);
		case 'drawio':
			return fromDrawio(content);
		case 'mermaid':
			return readMermaid(content, direction);
	}
}
