import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { getShape } from '@chart/catalogue';
import { describe, expect, it } from 'vitest';
import { nodeRect } from '../geometry/bounds.ts';
import { rectContainsRect } from '../geometry/rect.ts';
import { ChartDocumentSchema, type ChartNode, type Page } from '../model/schema.ts';
import { ConversionError } from './ConversionError.ts';
import { fromDrawio } from './drawio.ts';

function fixture(name: string): string {
	return readFileSync(new URL(`./fixtures/${name}.drawio`, import.meta.url), 'utf8');
}

function modelOf(cells: string): string {
	return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`;
}

function box(id: string, attributes: string, geometry = 'width="80" height="40"'): string {
	return `<mxCell id="${id}" vertex="1" ${attributes}><mxGeometry ${geometry} as="geometry"/></mxCell>`;
}

function pack(xml: string): string {
	return deflateRawSync(encodeURIComponent(xml)).toString('base64');
}

function repeat(count: number, write: (index: number) => string): string {
	return Array.from({ length: count }, (_, index) => write(index)).join('');
}

function readPage(source: string): Page {
	const { document } = fromDrawio(source);
	expect(ChartDocumentSchema.safeParse(document).error).toBeUndefined();
	return document.pages[0] as Page;
}

function firstLine(node: ChartNode | undefined): string {
	return node?.text.split('\n')[0] ?? '';
}

function countShapes(page: Page): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const { shape } of Object.values(page.nodes)) counts[shape] = (counts[shape] ?? 0) + 1;
	return counts;
}

/** `Visitors -[DNS]-> Route 53`, for lines that have text. */
function describeLines(page: Page): string[] {
	const nameOf = (end: { type: string; nodeId?: string }): string =>
		firstLine(page.nodes[end.nodeId ?? '']);
	return Object.values(page.edges)
		.filter((edge) => edge.text !== '')
		.map((edge) => `${nameOf(edge.source)} -[${edge.text}]-> ${nameOf(edge.target)}`);
}

function codeFrom(source: string): string {
	try {
		fromDrawio(source);
	} catch (error) {
		if (!(error instanceof ConversionError)) throw error;
		expect(error.userMessage).not.toBe('');
		return error.code;
	}
	return 'ACCEPTED';
}

describe('fromDrawio with real files', () => {
	it('reads the production diagram', () => {
		const { warnings } = fromDrawio(fixture('current-prod'));
		const page = readPage(fixture('current-prod'));
		expect(countShapes(page)).toEqual({
			'aws.acm': 2,
			'aws.cloudfront': 3,
			'aws.cloudwatch': 1,
			'aws.dynamodb': 1,
			'aws.eventbridge': 1,
			'aws.lambda': 1,
			'aws.region': 2,
			'aws.res.cloudfront-functions': 2,
			'aws.route-53': 1,
			'aws.s3': 3,
			'aws.secrets-manager': 1,
			'aws.ses': 1,
			'aws.sns': 1,
			'aws.sqs': 1,
			'aws.waf': 2,
			'general.person': 1,
			'general.rectangle': 2,
		});
		expect(warnings.join()).not.toContain('no matching shape');
		const edges = Object.values(page.edges);
		expect(edges).toHaveLength(24);
		expect(edges.every((edge) => edge.source.type === 'node')).toBe(true);
		expect(edges.every((edge) => edge.target.type === 'node')).toBe(true);
		expect(describeLines(page)).toEqual(
			expect.arrayContaining([
				'Visitors -[DNS]-> Route 53',
				'DynamoDB -[after 3 retries]-> SQS',
				'CloudWatch Alarms -[ALARM]-> SNS',
			]),
		);
	});

	it('reads the development diagram, with shapes inside the frames around them', () => {
		const page = readPage(fixture('current-dev'));
		const nodes = Object.values(page.nodes);
		expect(countShapes(page)).toMatchObject({ 'aws.s3': 5, 'aws.iam': 1, 'general.boundary': 1 });
		const frame = nodes.find((node) => node.shape === 'general.boundary');
		expect(frame?.text).toBe('NOT USED IN PRODUCTION YET');
		const inside = nodes.filter((node) => node.parentId === frame?.id).map(firstLine);
		expect(inside.sort()).toEqual(['IAM Role', 'S3 Bucket', 'S3 Bucket']);
		for (const node of nodes) {
			const parent = page.nodes[node.parentId ?? ''];
			if (parent) expect(rectContainsRect(nodeRect(parent), nodeRect(node))).toBe(true);
			expect(getShape(node.shape).id).toBe(node.shape);
		}
	});

	it('refuses a file that was cut off anywhere', () => {
		const source = fixture('current-prod');
		for (let length = 0; length < source.length - 20; length += 997) {
			expect(codeFrom(source.slice(0, length))).toBe('DRAWIO_INVALID');
		}
	});
});

describe('fromDrawio', () => {
	it('reads several pages, packed or not', () => {
		const first = pack(modelOf(box('a', 'value="Größe" parent="1"')));
		const second = modelOf(box('b', 'value="Two" parent="1"'));
		const { document } = fromDrawio(
			`<mxfile><diagram name="Packed">${first}</diagram><diagram name="Plain">${second}</diagram></mxfile>`,
		);
		expect(document.pages.map(({ name }) => name)).toEqual(['Packed', 'Plain']);
		expect(document.pages[0]?.nodes.a?.text).toBe('Größe');
		expect(document.pages[1]?.nodes.b?.text).toBe('Two');
	});

	it('makes nested positions absolute', () => {
		const lane = 'style="swimlane"';
		const page = readPage(
			modelOf(
				box('outer', `parent="1" ${lane}`, 'x="100" y="50" width="400" height="300"') +
					box('inner', `parent="outer" ${lane}`, 'x="20" y="40" width="200" height="200"') +
					box('leaf', 'parent="inner"', 'x="10" y="60" width="80" height="40"'),
			),
		);
		expect(page.nodes.leaf).toMatchObject({ x: 130, y: 150, parentId: 'inner' });
		expect(page.nodes.inner?.parentId).toBe('outer');
	});

	it('reads the look of shapes and lines', () => {
		const lineStyle =
			'edgeStyle=orthogonalEdgeStyle;exitX=1;exitY=0.25;entryX=0.5;entryY=0;startArrow=oval;endArrow=none;dashed=1';
		const page = readPage(
			modelOf(
				box(
					'a',
					'parent="1" value="&lt;b&gt;Save&lt;/b&gt;&lt;br&gt;the &amp;amp; file" style="html=1;fillColor=light-dark(#dae8fc,#1d293b);strokeColor=#112233;dashed=1"',
					'width="120" height="60"',
				) +
					box('b', 'parent="1" style="rhombus"', 'x="300" y="200" width="120" height="60"') +
					`<mxCell id="line" edge="1" parent="1" source="a" target="b" style="${lineStyle}"><mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="360" y="16"/></Array></mxGeometry></mxCell>` +
					'<mxCell id="text" vertex="1" connectable="0" parent="line" value="then" style="edgeLabel"><mxGeometry relative="1" as="geometry"/></mxCell>' +
					'<mxCell id="curve" edge="1" parent="1" source="b" target="a" style="curved=1"><mxGeometry relative="1" as="geometry"/></mxCell>',
			),
		);
		expect(page.nodes.a).toMatchObject({
			text: 'Save\nthe & file',
			// A pair of colours is one of ours, which suits both themes too.
			style: { fill: 'blue', stroke: '#112233', strokeStyle: 'dashed' },
		});
		expect(page.nodes.b?.shape).toBe('general.decision');
		expect(page.edges.line).toMatchObject({
			source: { nodeId: 'a', side: 'right', offset: 0.25 },
			target: { nodeId: 'b', side: 'top', offset: 0.5 },
			routing: 'orthogonal',
			startMarker: 'circle',
			endMarker: 'none',
			text: 'then',
			// One unit off in the file, which would show as a step in the line.
			waypoints: [{ x: 360, y: 15 }],
			style: { strokeStyle: 'dashed' },
		});
		expect(page.edges.curve?.routing).toBe('curved');
		expect(Object.keys(page.nodes)).toEqual(['a', 'b']);
	});

	it('knows Google Cloud icons, and names each unknown shape once', () => {
		const { document, warnings } = fromDrawio(
			modelOf(
				box('run', 'parent="1" style="shape=mxgraph.gcp2.cloud_run"') +
					box('odd', 'parent="1" style="shape=mxgraph.cisco19.warp_core"') +
					box('odd2', 'parent="1" style="shape=mxgraph.cisco19.warp_core"'),
			),
		);
		expect(document.pages[0]?.nodes.run?.shape).toBe('gcp.cloud-run');
		expect(document.pages[0]?.nodes.odd?.shape).toBe('general.rectangle');
		expect(warnings.join('\n').match(/warp.core/g)).toHaveLength(1);
	});

	it('keeps hostile text as text and drops links that run code', () => {
		const label =
			'&lt;img src=x onerror=alert(1)&gt;&lt;script&gt;alert(2)&lt;/script&gt;Hello &amp;lt;b&amp;gt;';
		const page = readPage(
			modelOf(
				box('a', `parent="1" style="html=1" value="${label}"`) +
					'<UserObject id="b" label="Bye" link="javascript:alert(1)"><mxCell vertex="1" parent="1"><mxGeometry width="80" height="40" as="geometry"/></mxCell></UserObject>',
			),
		);
		expect(page.nodes.a?.text).toBe('Hello <b>');
		expect(page.nodes.b).toMatchObject({ text: 'Bye', link: null });
	});

	it('survives numbers, parents and ids that make no sense', () => {
		const page = readPage(
			modelOf(
				box('a', 'parent="b" value="A"', 'x="NaN" y="1e400" width="-5" height="0"') +
					box('b', 'parent="a" value="B"') +
					box('__proto__', 'parent="nowhere" value="C"') +
					'<mxCell id="self" edge="1" parent="1" source="self" target="a"><mxGeometry relative="1" as="geometry"/></mxCell>',
			),
		);
		const texts = Object.values(page.nodes).map(({ text }) => text);
		expect(texts.sort()).toEqual(['A', 'B', 'C']);
	});

	it.each([
		['nothing', '', 'DRAWIO_INVALID'],
		['plain text', 'hello', 'DRAWIO_INVALID'],
		['a picture', '<svg></svg>', 'DRAWIO_INVALID'],
		['a damaged page', '<mxfile><diagram>!!not base64!!</diagram></mxfile>', 'DRAWIO_INVALID'],
		['an empty diagram', `<mxfile><diagram>${modelOf('')}</diagram></mxfile>`, 'DRAWIO_EMPTY'],
		[
			'declared entities',
			`<!DOCTYPE x [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]>${modelOf('')}`,
			'DRAWIO_INVALID',
		],
	])('explains what is wrong with %s', (_, source, code) => {
		expect(codeFrom(source)).toBe(code);
	});

	it('leaves entities it does not know as they are written', () => {
		const page = readPage(modelOf(box('a', 'parent="1" value="&secret;"')));
		expect(page.nodes.a?.text).toBe('&secret;');
	});
});

/** Each of these once held the server up for many seconds, or used up its memory. */
describe('fromDrawio on files made to be slow', () => {
	const filesWith = (count: number, page: string): string =>
		`<mxfile>${`<diagram>${page}</diagram>`.repeat(count)}</mxfile>`;
	const nested = (count: number, style: string): string =>
		modelOf(
			repeat(count, (index) => {
				const side = 5_000 - 2 * index;
				const geometry = `x="${index}" y="${index}" width="${side}" height="${side}"`;
				return box(`n${index}`, `parent="1" style="${style}"`, geometry);
			}),
		);
	const nestedParents = modelOf(
		repeat(5_000, (index) =>
			box(`n${index}`, `parent="${index ? `n${index - 1}` : 1}" style="swimlane"`),
		),
	);
	const linesBetweenTwo = modelOf(
		box('a', 'parent="1"') +
			box('b', 'parent="1"', 'x="900" y="500" width="80" height="40"') +
			repeat(
				3_900,
				(index) =>
					`<mxCell id="e${index}" edge="1" parent="1" source="a" target="b" value="t" style="edgeStyle=orthogonalEdgeStyle"><mxGeometry relative="1" x="0.2" as="geometry"/></mxCell>`,
			),
	);

	it.each([
		['many pages that unpack to a lot', filesWith(12, pack(modelOf(' '.repeat(3_000_000))))],
		['many pages full of cells', filesWith(12, pack(modelOf('<mxCell/>'.repeat(20_000))))],
		['too many pages, before any is unpacked', filesWith(51, 'not even packed')],
		['a page that unpacks to too much', filesWith(1, pack('a'.repeat(30_000_000)))],
		['elements nested too deep', '<a>'.repeat(200_000)],
		['too many characters', `<mxfile>${' '.repeat(20_000_001)}</mxfile>`],
		['containers nested by position', nested(1_990, 'swimlane')],
		['plain boxes nested by position', nested(1_990, 'rounded=1')],
		['cells nested by parent', nestedParents],
	])('refuses %s', (_, source) => {
		const started = performance.now();
		expect(codeFrom(source)).toBe('DRAWIO_TOO_LARGE');
		expect(performance.now() - started).toBeLessThan(2_000);
	});

	it.each([
		['containers nested within reason', nested(45, 'swimlane')],
		['a label of spaces', modelOf(box('a', `parent="1" value="a${' '.repeat(1_000_000)}b"`))],
		[
			'a label of tags',
			modelOf(box('a', `parent="1" style="html=1" value="${'&lt;b&gt;a'.repeat(100_000)}"`)),
		],
		['thousands of lines between two shapes', linesBetweenTwo],
	])('reads %s in good time', (_, source) => {
		const started = performance.now();
		expect(codeFrom(source)).toBe('ACCEPTED');
		expect(performance.now() - started).toBeLessThan(2_000);
	});
});
