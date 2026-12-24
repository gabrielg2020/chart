import { describe, expect, it } from 'vitest';
import { createEdge, createNode } from '../model/create.ts';
import { PaletteNames } from '../model/schema.ts';
import {
	contrastRatio,
	PaletteSwatches,
	readableText,
	readableTint,
	StickyNoteSwatch,
	Themes,
} from './colours.ts';
import { resolveEdgeLook } from './edgeScene.ts';
import { resolveNodeLook } from './nodeLook.ts';
import type { Theme } from './types.ts';

const themes: Theme[] = ['light', 'dark'];

describe.each(themes)('colours in the %s theme', (theme) => {
	const { canvas, ink, inkSoft, line } = Themes[theme];

	it.each(PaletteNames)('%s text reads on its fill and on the canvas', (name) => {
		const { fill, stroke, text } = PaletteSwatches[name][theme];
		expect(contrastRatio(text, fill)).toBeGreaterThanOrEqual(4.5);
		expect(contrastRatio(text, canvas)).toBeGreaterThanOrEqual(4.5);
		expect(contrastRatio(stroke, canvas)).toBeGreaterThanOrEqual(2.5);
	});

	it('reads everywhere else', () => {
		const note = StickyNoteSwatch[theme];
		expect(contrastRatio(note.text, note.fill)).toBeGreaterThanOrEqual(4.5);
		expect(contrastRatio(ink, canvas)).toBeGreaterThanOrEqual(7);
		expect(contrastRatio(inkSoft, canvas)).toBeGreaterThanOrEqual(4.5);
		expect(contrastRatio(line, canvas)).toBeGreaterThanOrEqual(4.5);
	});
});

describe('readable colours', () => {
	it('finds letters that read on any fill', () => {
		for (let level = 0; level < 256; level += 5) {
			const part = level.toString(16).padStart(2, '0');
			for (const fill of [`#${part}${part}${part}`, `#${part}4fff`, `#ff${part}00`]) {
				expect(contrastRatio(readableText(fill), fill), fill).toBeGreaterThanOrEqual(4.3);
				const tint = readableTint('#7aa116', fill);
				expect(contrastRatio(tint, fill), fill).toBeGreaterThanOrEqual(4.3);
			}
		}
	});

	it('writes in white on the vivid colours AWS uses', () => {
		expect(readableText('#8c4fff')).toBe('#ffffff');
		expect(readableText('#e7157b')).toBe('#ffffff');
	});
});

describe('resolveNodeLook', () => {
	it('keeps a mixed colour the same in both themes', () => {
		const node = createNode({ shape: 'general.rectangle', style: { fill: '#ff9900' } });
		expect(resolveNodeLook(node, 'dark')).toEqual(resolveNodeLook(node, 'light'));
	});

	it('follows the theme for a named colour and carries it to the outline and text', () => {
		const node = createNode({ shape: 'general.rectangle', style: { fill: 'blue' } });
		for (const theme of themes) {
			expect(resolveNodeLook(node, theme)).toMatchObject(PaletteSwatches.blue[theme]);
		}
	});

	it('lets an explicit choice win', () => {
		const style = { fill: 'blue', stroke: 'red', textColour: '#123456', strokeWidth: 4 };
		const look = resolveNodeLook(createNode({ shape: 'general.rectangle', style }), 'light');
		expect(look).toMatchObject({
			stroke: PaletteSwatches.red.light.stroke,
			text: '#123456',
			strokeWidth: 4,
		});
	});

	it('reads the text under a person against the canvas, not the fill', () => {
		const node = createNode({ shape: 'general.person', style: { fill: '#101010' } });
		expect(contrastRatio(resolveNodeLook(node, 'light').text, '#ffffff')).toBeGreaterThan(4.5);
	});
});

describe('resolveEdgeLook', () => {
	it('gives text a readable form of the colour of its line', () => {
		const ends = { type: 'point', x: 0, y: 0 } as const;
		const edge = createEdge({ source: ends, target: ends, style: { stroke: '#ffee00' } });
		const { stroke, text } = resolveEdgeLook(edge, 'light');
		expect(stroke).toBe('#ffee00');
		expect(contrastRatio(text, '#ffffff')).toBeGreaterThanOrEqual(4.5);
	});
});
