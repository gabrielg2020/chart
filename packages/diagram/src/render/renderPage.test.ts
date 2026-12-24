import { Shapes } from '@chart/catalogue';
import { describe, expect, it } from 'vitest';
import { createEdge, createNode, createPage } from '../model/create.ts';
import { type ChartEdge, type ChartNode, Markers, type Page } from '../model/schema.ts';
import { nodeScene } from './nodeScene.ts';
import { paintOrder } from './paintOrder.ts';
import { type RenderOptions, renderPageToSvg } from './renderPage.ts';
import { shapePreview } from './shapePreview.ts';
import { primitiveToSvg } from './svg.ts';

const options: RenderOptions = {
	theme: 'light',
	background: 'solid',
	iconHref: (icon) => `/icons/${icon}`,
};

function pageOf(nodes: ChartNode[], edges: ChartEdge[] = []): Page {
	return createPage({
		nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
		edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
	});
}

/** A strict reading of the few parts of XML the renderer writes. Returns the tag names it met. */
function parseTags(xml: string): string[] {
	expect(xml).toMatch(/^(?:[\t\n\r]|\P{Cc})*$/u);
	const open: string[] = [];
	const names: string[] = [];
	const token = /<\/([a-z]+)>|<([a-z]+)((?: [a-z:-]+="[^"<]*")*)(\/?)>|([^<]+)/gi;
	let position = 0;
	for (const match of xml.matchAll(token)) {
		expect(match.index).toBe(position);
		position += match[0].length;
		const [, closed, opened, attributes = '', isEmpty, text = ''] = match;
		if (closed) expect(open.pop()).toBe(closed);
		if (opened) names.push(opened);
		if (opened && !isEmpty) open.push(opened);
		const written = [...attributes.matchAll(/ ([a-z:-]+)=/gi)].map(([, name]) => name);
		expect(new Set(written).size).toBe(written.length);
		expect((attributes + text).replace(/&(?:amp|lt|gt|quot|#39);/g, '')).not.toMatch(/[&>]/);
	}
	expect(position).toBe(xml.length);
	expect(open).toEqual([]);
	return names;
}

function render(page: Page, extra: Partial<RenderOptions> = {}): string {
	return renderPageToSvg(page, { ...options, ...extra }).svg;
}

describe('renderPageToSvg', () => {
	it('draws every shape in the catalogue in both themes, at any size', () => {
		for (const shape of Shapes) {
			for (const theme of ['light', 'dark'] as const) {
				const nodes = [
					createNode({ shape: shape.id, text: 'Some & text\nid: uuid' }),
					createNode({ shape: shape.id, width: 1, height: 1 }),
				];
				const svg = render(pageOf(nodes), { theme });
				expect(svg, shape.id).not.toMatch(/NaN|undefined|Infinity/);
				parseTags(svg);
				const preview = shapePreview(shape.id, theme).primitives;
				expect(preview.length, shape.id).toBeGreaterThan(0);
				const drawn = preview.map((item) => primitiveToSvg(item, options.iconHref)).join('');
				expect(drawn, shape.id).not.toMatch(/NaN|undefined|Infinity/);
			}
		}
	});

	it('draws every marker at both ends', () => {
		for (const marker of Markers) {
			const edge = createEdge({
				source: { type: 'point', x: 0, y: 0 },
				target: { type: 'point', x: 120, y: 60 },
				startMarker: marker,
				endMarker: marker,
			});
			const svg = render(pageOf([], [edge]));
			parseTags(svg);
			expect(svg).not.toMatch(/NaN|undefined/);
		}
	});

	it('keeps hostile text as text', () => {
		const hostile = [
			'</text><script>alert(1)</script>',
			']]> <!-- <![CDATA[',
			'"\' onload="alert(1)" &lt; &#0; &bogus;',
			'\u0000\u0008\u001b\ud800\uffff',
			'}</style><style>*{display:none}',
			'🚀 日本語 👨‍👩‍👧',
		].join('\n');
		const table = createNode({ shape: 'general.table', text: hostile, width: 900, height: 400 });
		const nodes = [
			createNode({ shape: 'general.rectangle', text: hostile, width: 900 }),
			createNode({ shape: 'general.container', text: hostile }),
			table,
		];
		const edge = createEdge({
			source: { type: 'point', x: 0, y: 0 },
			target: { type: 'point', x: 300, y: 0 },
			text: hostile,
		});
		const page = { ...pageOf(nodes, [edge]), name: hostile };
		const names = new Set(parseTags(render(page)));
		expect([...names].sort()).toEqual(['path', 'rect', 'svg', 'text', 'tspan']);
	});

	it('links only to web and mail addresses', () => {
		const withLink = (link: string): string =>
			render(pageOf([createNode({ shape: 'general.rectangle', link })]));
		expect(withLink('https://a.b/?x=1&y="2"')).toContain(
			'href="https://a.b/?x=1&amp;y=&quot;2&quot;"',
		);
		expect(withLink('mailto:someone@example.com')).toContain('<a ');
		for (const link of [
			'javascript:alert(1)',
			' javascript:alert(1)',
			'java\nscript:alert(1)',
			'data:text/html,<script>',
			'//evil.example',
			'https://a.b\njavascript:alert(1)',
		]) {
			expect(withLink(link), link).not.toContain('<a ');
		}
	});

	it('gives an empty page a small picture', () => {
		const { svg, width, height } = renderPageToSvg(createPage(), options);
		expect(parseTags(svg)).toEqual(['svg', 'rect']);
		expect(width).toBeGreaterThan(0);
		expect(height).toBeGreaterThan(0);
	});

	it('leaves the background out when it should be transparent', () => {
		expect(render(createPage(), { background: 'transparent' })).not.toContain('<rect');
	});

	it('draws only what touches the crop, at the size of the crop', () => {
		const near = createNode({ shape: 'general.rectangle', x: 0, y: 0, text: 'near' });
		const far = createNode({ shape: 'general.rectangle', x: 900, y: 0, text: 'far away' });
		const crop = { x: -10, y: -10, width: 200, height: 100 };
		const { svg, width, height } = renderPageToSvg(pageOf([near, far]), { ...options, crop });
		expect([width, height]).toEqual([200, 100]);
		expect(svg).toContain('near');
		expect(svg).not.toContain('far away');
	});

	it('puts font rules in without letting them end the style element', () => {
		const svg = render(createPage(), { fontCss: "@font-face{src:url('a')}</style><script>" });
		expect(new Set(parseTags(svg))).toEqual(new Set(['svg', 'style', 'rect']));
	});
});

describe('a card behind an icon', () => {
	it('leaves a margin, so its colour shows around a solid tile', () => {
		const lambda = createNode({ shape: 'aws.lambda', x: 0, y: 0, width: 100, height: 100 });
		const imageOf = (node: ChartNode): unknown =>
			nodeScene(node, 'light').find(({ type }) => type === 'image');
		expect(imageOf(lambda)).toMatchObject({ x: 0, width: 100 });
		expect(imageOf({ ...lambda, style: { fill: 'yellow' } })).toMatchObject({ x: 14, width: 72 });
	});
});

describe('paintOrder', () => {
	it('draws outer containers first, then lines, then shapes from back to front', () => {
		const outer = createNode({ id: 'outer', shape: 'general.container', z: 9 });
		const inner = createNode({ id: 'inner', shape: 'general.container', z: 1, parentId: 'outer' });
		const top = createNode({ id: 'top', shape: 'general.rectangle', z: 5 });
		const under = createNode({ id: 'under', shape: 'general.rectangle', z: 2, parentId: 'inner' });
		const order = paintOrder(pageOf([top, inner, under, outer]));
		expect(order.containers.map(({ id }) => id)).toEqual(['outer', 'inner']);
		expect(order.nodes.map(({ id }) => id)).toEqual(['under', 'top']);
	});

	it('settles ties by id, whatever order the page was built in', () => {
		const point = { type: 'point', x: 0, y: 0 } as const;
		const nodes = ['b', 'a', 'c'].flatMap((id) => [
			createNode({ id, shape: 'general.rectangle' }),
			createNode({ id: `${id}-frame`, shape: 'general.container' }),
		]);
		const edges = ['y', 'x'].map((id) => createEdge({ id, source: point, target: point }));
		const ids = (page: Page): string[][] =>
			Object.values(paintOrder(page)).map((group: { id: string }[]) => group.map(({ id }) => id));
		const order = ids(pageOf(nodes, edges));
		expect(order).toEqual([
			['a-frame', 'b-frame', 'c-frame'],
			['x', 'y'],
			['a', 'b', 'c'],
		]);
		expect(ids(pageOf(nodes.toReversed(), edges.toReversed()))).toEqual(order);
	});
});
