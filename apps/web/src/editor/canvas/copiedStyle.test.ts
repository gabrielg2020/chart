import type { Page } from '@chart/diagram';
import { expect, it } from 'vitest';
import { copiedStyle, copyStyleOf, pasteStyleOnto } from './copiedStyle.ts';
import { box, line, pageOf } from './testPages.ts';

const page = pageOf(
	[
		box('a', 0, 0, { text: 'Mine', style: { fill: 'red', bold: true } }),
		box('b', 200, 0, { text: 'Kept', style: { stroke: 'blue', fontSize: 30 } }),
		box('locked', 400, 0, { locked: true }),
	],
	[
		line('ab', 'a', 'b', {
			style: { strokeStyle: 'dashed' },
			routing: 'curved',
			startMarker: 'one',
			endMarker: 'many',
			text: 'has',
		}),
		line('ba', 'b', 'a', { style: { stroke: 'green' }, text: 'kept' }),
	],
);

function pasted(shapes: string[], lines: string[], onto: string[]): Page {
	copyStyleOf(
		shapes.map((id) => page.nodes[id] as never),
		lines.map((id) => page.edges[id] as never),
	);
	return pasteStyleOnto(page, onto, copiedStyle.getState());
}

it('gives shapes the whole look of the copied one, and nothing but its look', () => {
	const { nodes, edges } = pasted(['a'], [], ['b', 'locked', 'ab']);
	expect(nodes.b).toEqual({ ...page.nodes.b, style: { fill: 'red', bold: true } });
	expect(nodes.locked).toBe(page.nodes.locked);
	expect(edges.ab).toBe(page.edges.ab);
});

it('gives lines the ends and route of the copied one as well', () => {
	const { nodes, edges } = pasted([], ['ab'], ['ba', 'b']);
	expect(edges.ba).toEqual({
		...page.edges.ba,
		style: { strokeStyle: 'dashed' },
		routing: 'curved',
		startMarker: 'one',
		endMarker: 'many',
	});
	expect(nodes.b).toBe(page.nodes.b);
});

it('restyles shapes and lines together when both were copied', () => {
	const { nodes, edges } = pasted(['a'], ['ab'], ['b', 'ba']);
	expect(nodes.b?.style).toEqual(page.nodes.a?.style);
	expect(edges.ba?.style).toEqual(page.edges.ab?.style);
});
