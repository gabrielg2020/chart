import { htmlToText } from './htmlText.ts';

export interface MermaidText {
	text: string;
	bold: boolean;
	italic: boolean;
}

const mostCharacters = 50_000;
const fontIcon = /\bfa[a-z]{0,2}:fa-[\w-]+\s*/g;

/** `**bold**`, `_italic_` and list marks in Mermaid's markdown strings, down to their words. */
function stripMarkdown(text: string): MermaidText {
	const bold = /^\s*(?:\*\*|__)[^*_]+(?:\*\*|__)\s*$/.test(text);
	const italic = !bold && /^\s*[*_][^*_]+[*_]\s*$/.test(text);
	const plain = text
		.replace(/(\*\*|__)(?=\S)([^*_\n]+)\1/g, '$2')
		.replace(/(^|[^\w*])[*_](?=\S)([^*_\n]+)[*_](?!\w)/gm, '$1$2')
		.replace(/^[ \t]+/gm, '');
	return { text: plain, bold, italic };
}

/** What a reader sees of a label, whichever way it was quoted. */
export function readMermaidText(source: string): MermaidText {
	let text = source.slice(0, mostCharacters).trim();
	if (text.length > 1 && text.startsWith('"') && text.endsWith('"')) text = text.slice(1, -1);
	text = text.trim();
	const isMarkdown = text.length > 1 && text.startsWith('`') && text.endsWith('`');
	const markdown = isMarkdown
		? stripMarkdown(text.slice(1, -1))
		: { text, bold: false, italic: false };
	const html = markdown.text
		.replace(fontIcon, '')
		.replace(/#(\d{1,7});/g, '&#$1;')
		.replace(/#([a-z]\w{1,30});/gi, '&$1;')
		.replace(/\\n|\r?\n/g, '<br/>');
	const read = htmlToText(html);
	return {
		text: read.text,
		bold: markdown.bold || read.bold,
		italic: markdown.italic || read.italic,
	};
}
