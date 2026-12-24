import {
	ChartEdgeSchema,
	type ChartNode,
	ChartNodeSchema,
	type Clipboard,
	createNode,
	IdSchema,
	Limits,
	LineHeight,
	measureText,
	wrapText,
} from '@chart/diagram';
import { z } from 'zod';

const ClipboardSchema = z.object({
	type: z.literal('chart/elements'),
	nodes: z.array(ChartNodeSchema).max(Limits.nodesPerPage),
	edges: z.array(ChartEdgeSchema).max(Limits.edgesPerPage),
	pickedLines: z.array(IdSchema).max(Limits.edgesPerPage).default([]),
});

/** What goes on the system clipboard: our own data for charts, and plain text for everything else. */
export interface ClipboardContent {
	html: string;
	text: string;
}

const attribute = 'data-chart-elements';

function toBase64(text: string): string {
	let binary = '';
	for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
	return btoa(binary);
}

function fromBase64(encoded: string): string {
	return new TextDecoder().decode(Uint8Array.from(atob(encoded), (letter) => letter.charCodeAt(0)));
}

function escapeHtml(text: string): string {
	return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function writeClipboard(clipboard: Clipboard): ClipboardContent {
	const data = JSON.stringify({ type: 'chart/elements', ...clipboard });
	const text = [...clipboard.nodes, ...clipboard.edges]
		.map((element) => element.text.trim())
		.filter(Boolean)
		.join('\n');
	// Browsers clean pasted HTML but leave data attributes alone, on any system and in any tab.
	const html = `<meta charset="utf-8"><div ${attribute}="${toBase64(data)}">${escapeHtml(text).replaceAll('\n', '<br>')}</div>`;
	return { html, text: text === '' ? ' ' : text };
}

function parseElements(json: string): Clipboard | null {
	try {
		const parsed = ClipboardSchema.safeParse(JSON.parse(json));
		if (!parsed.success) return null;
		const { nodes, edges, pickedLines } = parsed.data;
		return nodes.length + edges.length > 0 ? { nodes, edges, pickedLines } : null;
	} catch {
		return null;
	}
}

/** Shapes and lines copied from a chart, here or in another tab, or null for anything else. */
export function readClipboard({ html, text }: ClipboardContent): Clipboard | null {
	const encoded = new RegExp(`${attribute}="([A-Za-z0-9+/=]+)"`).exec(html)?.[1];
	if (encoded) {
		try {
			return parseElements(fromBase64(encoded));
		} catch {
			return null;
		}
	}
	return text.startsWith('{') ? parseElements(text) : null;
}

const widestText = 400;

/** A piece of text pasted from elsewhere, as a shape just big enough for it. */
export function textShape(pasted: string): ChartNode | null {
	const text = pasted.replaceAll('\r\n', '\n').trim().slice(0, Limits.textLength);
	if (text === '') return null;
	const font = { fontSize: 16, bold: false, italic: false };
	const padding = { x: 8, y: 6 };
	const longest = Math.max(...text.split('\n').map((line) => measureText(line, font)));
	const width = Math.ceil(Math.min(widestText, longest)) + padding.x + 2;
	const lines = wrapText(text, width - padding.x, font).length;
	const height = Math.ceil(lines * font.fontSize * LineHeight) + padding.y;
	return createNode({ shape: 'general.text', text, width: Math.max(40, width), height });
}
