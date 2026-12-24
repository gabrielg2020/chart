import type { ImportFormat, ImportRequest } from '@chart/contract';

export const ImportFileTypes = '.drawio,.xml,.mmd,.mermaid,.md,.json';
const longestContent = 10_000_000;
const longestTitle = 200;

export type ImportSource = Required<Pick<ImportRequest, 'format' | 'content' | 'title'>>;

export class ImportFileError extends Error {
	readonly code = 'IMPORT_FILE';
	constructor(public readonly userMessage: string) {
		super(userMessage);
		this.name = 'ImportFileError';
	}
}

const mermaidKinds =
	/^(graph|flowchart|sequenceDiagram|classDiagram|stateDiagram|erDiagram|architecture|block|C4\w+|mindmap|journey|gantt|pie|gitGraph|timeline|quadrantChart|requirementDiagram|sankey|xychart|kanban|packet|radar)(-\w+)*\b/;

/** Mermaid allows settings and comments above the line that says what kind of diagram it is. */
function looksLikeMermaid(content: string): boolean {
	const body = content
		.trimStart()
		.replace(/^---\r?\n[\s\S]*?\r?\n---\s*/, '')
		.replace(/^(\s*%%.*(\r?\n|$))+/, '')
		.trimStart();
	return mermaidKinds.test(body);
}

function mermaidBlocks(markdown: string): string[] {
	const blocks = markdown.matchAll(
		/^[ \t]*(`{3,}|~{3,})[ \t]*\{?\.?mermaid\b[^\n]*\n([\s\S]*?)^[ \t]*\1[ \t]*$/gim,
	);
	return [...blocks].map((block) => block[2]?.trim() ?? '').filter(Boolean);
}

/** Judges by what is inside, since `.xml` and pasted text say nothing about themselves. */
export function detectImportFormat(content: string): ImportFormat | null {
	const start = content.replace(/^\uFEFF/, '').trimStart();
	if (start.startsWith('<')) return /<(mxfile|mxGraphModel)\b/.test(start) ? 'drawio' : null;
	if (start.startsWith('{')) {
		try {
			const value: unknown = JSON.parse(start);
			return typeof value === 'object' && value !== null ? 'json' : null;
		} catch {
			return null;
		}
	}
	if (looksLikeMermaid(start) || mermaidBlocks(start).length > 0) return 'mermaid';
	return null;
}

export function titleFromFileName(fileName: string): string {
	const title = fileName
		.replace(/\.(drawio|xml|mmd|mermaid|md|json|txt)$/i, '')
		.replace(/\.(drawio|chart)$/i, '')
		.trim();
	return title.slice(0, longestTitle) || 'Imported chart';
}

/** What to send for one file or pasted text. A Markdown file can hold several diagrams. */
export function readImport(content: string, title: string): ImportSource[] {
	const text = content.replace(/^\uFEFF/, '');
	if (!text.trim()) throw new ImportFileError('There is nothing in it.');
	if (text.length > longestContent)
		throw new ImportFileError('It is over 10 MB, which is too large.');

	const format = detectImportFormat(text);
	if (format === null) throw new ImportFileError(explainUnknown(text));
	if (format !== 'mermaid') return [{ format, content: text, title }];

	const blocks = mermaidBlocks(text);
	if (blocks.length <= 1) return [{ format, content: blocks[0] ?? text, title }];
	return blocks.map((block, index) => ({
		format,
		content: block,
		title: `${title.slice(0, longestTitle - 4)} ${index + 1}`,
	}));
}

function explainUnknown(text: string): string {
	const start = text.trimStart();
	if (start.startsWith('<'))
		return 'It is not a draw.io file. Export from draw.io as .drawio or .xml.';
	if (start.startsWith('{')) return 'It is not complete JSON.';
	return 'There is no draw.io, Mermaid or Chart drawing in it.';
}
