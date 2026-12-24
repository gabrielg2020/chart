import { describe, expect, it } from 'vitest';
import {
	detectImportFormat,
	ImportFileError,
	readImport,
	titleFromFileName,
} from './importSources.ts';

const drawio = '<mxfile host="app.diagrams.net"><diagram>abc</diagram></mxfile>';

describe('detectImportFormat', () => {
	it.each([
		['a draw.io file', `<?xml version="1.0"?>\n${drawio}`, 'drawio'],
		['a bare draw.io model', '<mxGraphModel dx="1"><root/></mxGraphModel>', 'drawio'],
		['a draw.io file with a byte order mark', `\uFEFF${drawio}`, 'drawio'],
		['other XML', '<svg xmlns="http://www.w3.org/2000/svg"/>', null],
		['Mermaid', 'flowchart LR\n  a --> b', 'mermaid'],
		['Mermaid with a version suffix', 'stateDiagram-v2\n  [*] --> On', 'mermaid'],
		['an architecture diagram', 'architecture-beta\n  group api(cloud)[API]', 'mermaid'],
		[
			'Mermaid under settings and comments',
			'---\ntitle: Orders\n---\n%% drawn by hand\n%%{init: {}}%%\ngraph TD\n a-->b',
			'mermaid',
		],
		['Mermaid inside Markdown', '# Notes\n\n```mermaid\ngraph TD\na-->b\n```\n', 'mermaid'],
		['a chart as JSON', '{"version":1,"pages":[]}', 'json'],
		['half a JSON file', '{"version":1,', null],
		['ordinary writing', 'Graphs are useful for planning.', null],
		['writing that starts with a diagram word', 'graphs and charts', null],
	])('recognises %s', (_, content, expected) => {
		expect(detectImportFormat(content)).toBe(expected);
	});
});

describe('readImport', () => {
	it('sends only the diagram out of a Markdown file', () => {
		const markdown = 'Intro\r\n\r\n```mermaid\r\ngraph TD\r\na-->b\r\n```\r\nMore';
		expect(readImport(markdown, 'Notes')).toEqual([
			{ format: 'mermaid', content: 'graph TD\r\na-->b', title: 'Notes' },
		]);
	});

	it('makes one chart for each diagram in a Markdown file', () => {
		const markdown = '```mermaid\ngraph TD\na-->b\n```\n\n~~~ mermaid\ngraph LR\nc-->d\n~~~\n';
		const sources = readImport(markdown, 'Notes');
		expect(sources.map(({ title }) => title)).toEqual(['Notes 1', 'Notes 2']);
		expect(sources[1]?.content).toBe('graph LR\nc-->d');
	});

	it.each([
		['an empty file', '  \n'],
		['Markdown without a diagram', '# Notes\n\nNothing drawn here.'],
		['a picture exported from draw.io', '<svg><path/></svg>'],
	])('explains why %s cannot be opened', (_, content) => {
		expect(() => readImport(content, 'Notes')).toThrow(ImportFileError);
	});
});

describe('titleFromFileName', () => {
	it.each([
		['Orders service.drawio', 'Orders service'],
		['network.drawio.xml', 'network'],
		['v1.2 plan.md', 'v1.2 plan'],
		['.json', 'Imported chart'],
	])('names %s', (fileName, title) => {
		expect(titleFromFileName(fileName)).toBe(title);
	});
});
