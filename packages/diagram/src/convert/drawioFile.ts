import { Limits, type Point } from '../model/schema.ts';
import { ConversionError } from './ConversionError.ts';
import { DrawioStyle } from './drawioStyle.ts';
import { InflateError, inflateRaw } from './inflate.ts';
import { childElement, parseXml, type XmlBudget, type XmlElement, XmlError } from './xml.ts';

export interface DrawioGeometry {
	x: number;
	y: number;
	width: number;
	height: number;
	/** The position is a fraction of the parent, or for text on a line, a place along it. */
	isRelative: boolean;
	offset: Point;
	points: Point[];
	source: Point | null;
	target: Point | null;
}

export interface DrawioCell {
	id: string;
	parentId: string;
	/** Layers, and the root above them, are neither shapes nor lines. */
	kind: 'vertex' | 'edge' | 'layer';
	value: string;
	style: DrawioStyle;
	sourceId: string | null;
	targetId: string | null;
	geometry: DrawioGeometry;
	isVisible: boolean;
	isCollapsed: boolean;
	tooltip: string;
	link: string;
	/** Data the owner attached to the shape. */
	data: ReadonlyMap<string, string>;
}

export interface DrawioPage {
	name: string;
	cells: DrawioCell[];
}

/** Shared by all pages of one file, because a small file can hold many that unpack to a lot. */
interface Budget extends XmlBudget {
	characters: number;
}

function newBudget(): Budget {
	return { characters: 20_000_000, elements: 50_000, attributes: 1_000_000, depth: 100 };
}

function invalidFile(message: string, userMessage: string): ConversionError {
	return new ConversionError(message, 'DRAWIO_INVALID', userMessage);
}

function tooLarge(message: string): ConversionError {
	return new ConversionError(message, 'DRAWIO_TOO_LARGE', 'This draw.io file is too large.');
}

function parse(source: string, budget: Budget): XmlElement {
	budget.characters -= source.length;
	if (budget.characters < 0) throw tooLarge('More characters than one file may have');
	try {
		return parseXml(source, budget);
	} catch (error) {
		if (!(error instanceof XmlError)) throw error;
		switch (error.problem) {
			case 'too-large':
				throw tooLarge(error.message);
			case 'truncated':
				throw invalidFile(error.message, 'This draw.io file is cut short. Try saving it again.');
			case 'doctype':
				throw invalidFile(
					error.message,
					'This is not a draw.io file. Save the diagram as .drawio or .xml and try again.',
				);
			case 'malformed':
				throw invalidFile(error.message, 'This does not look like a draw.io file.');
		}
	}
}

/** Undoes draw.io's packing: base64 around raw deflate around URI encoding. */
function unpack(text: string, budget: Budget): string {
	try {
		const packed = Uint8Array.from(atob(text.replace(/\s+/g, '')), (character) =>
			character.charCodeAt(0),
		);
		const unpacked = new TextDecoder().decode(inflateRaw(packed, budget.characters));
		budget.characters -= unpacked.length;
		return unpacked.trimStart().startsWith('<') ? unpacked : decodeURIComponent(unpacked);
	} catch (error) {
		if (error instanceof InflateError && error.problem === 'too-large') {
			throw tooLarge(error.message);
		}
		throw invalidFile(
			`A page could not be unpacked: ${error instanceof Error ? error.message : error}`,
			'A page of this draw.io file is damaged. Try saving it again without compression.',
		);
	}
}

function pageModel(diagram: XmlElement, budget: Budget): XmlElement | null {
	const direct = childElement(diagram, 'mxGraphModel');
	if (direct) return direct;
	const text = diagram.text.trim();
	if (text === '') return null;
	const model = parse(text.startsWith('<') ? text : unpack(text, budget), budget);
	return model.name === 'mxGraphModel' ? model : (childElement(model, 'mxGraphModel') ?? null);
}

export function readDrawioFile(source: string): DrawioPage[] {
	const budget = newBudget();
	const root = parse(source, budget);
	if (root.name === 'mxGraphModel') return [{ name: 'Page 1', cells: readCells(root) }];
	if (root.name !== 'mxfile') {
		throw invalidFile(
			`The root element is ${root.name}`,
			root.name === 'svg'
				? 'This is a picture of a diagram. Save the diagram as .drawio and try again.'
				: 'This does not look like a draw.io file.',
		);
	}
	const diagrams = root.children.filter((child) => child.name === 'diagram');
	if (diagrams.length > Limits.pages) {
		throw new ConversionError(
			`The file has ${diagrams.length} pages`,
			'DRAWIO_TOO_LARGE',
			`A chart can hold up to ${Limits.pages} pages, and this file has ${diagrams.length}.`,
		);
	}
	return diagrams.map((diagram, index) => {
		const model = pageModel(diagram, budget);
		return {
			name: diagram.attributes.get('name')?.trim() || `Page ${index + 1}`,
			cells: model ? readCells(model) : [],
		};
	});
}

const wrapperAttributes = new Set(['id', 'label', 'link', 'tooltip', 'placeholders', 'tags']);

function readCells(model: XmlElement): DrawioCell[] {
	const root = childElement(model, 'root');
	return (root?.children ?? []).flatMap((element, index) => {
		if (element.name === 'mxCell') return readCell(element, null, index);
		if (element.name !== 'object' && element.name !== 'UserObject') return [];
		const cell = childElement(element, 'mxCell');
		return cell ? readCell(cell, element, index) : [];
	});
}

function readCell(cell: XmlElement, wrapper: XmlElement | null, index: number): DrawioCell {
	const get = (name: string): string => cell.attributes.get(name) ?? '';
	const extra = wrapper?.attributes ?? new Map<string, string>();
	const data = new Map([...extra].filter(([name]) => !wrapperAttributes.has(name)));
	const label = wrapper ? (extra.get('label') ?? '') : get('value');
	return {
		id: extra.get('id') || get('id') || `cell-${index}`,
		parentId: get('parent'),
		kind: get('vertex') === '1' ? 'vertex' : get('edge') === '1' ? 'edge' : 'layer',
		value: extra.get('placeholders') === '1' ? fillPlaceholders(label, data) : label,
		style: new DrawioStyle(get('style')),
		sourceId: get('source') || null,
		targetId: get('target') || null,
		geometry: readGeometry(childElement(cell, 'mxGeometry')),
		isVisible: get('visible') !== '0',
		isCollapsed: get('collapsed') === '1',
		tooltip: extra.get('tooltip') ?? '',
		link: extra.get('link') ?? '',
		data,
	};
}

function fillPlaceholders(label: string, data: ReadonlyMap<string, string>): string {
	return label.replace(/%([\w-]{1,100})%/g, (whole, name: string) => data.get(name) ?? whole);
}

function readNumber(element: XmlElement, name: string): number {
	const value = Number.parseFloat(element.attributes.get(name) ?? '');
	return Number.isFinite(value) ? value : 0;
}

function readPoint(element: XmlElement): Point {
	return { x: readNumber(element, 'x'), y: readNumber(element, 'y') };
}

function readGeometry(element: XmlElement | undefined): DrawioGeometry {
	const geometry: DrawioGeometry = {
		x: 0,
		y: 0,
		width: 0,
		height: 0,
		isRelative: false,
		offset: { x: 0, y: 0 },
		points: [],
		source: null,
		target: null,
	};
	if (!element) return geometry;
	const box = { ...readPoint(element), ...readSize(element) };
	Object.assign(geometry, box, { isRelative: element.attributes.get('relative') === '1' });
	for (const child of element.children) {
		switch (child.attributes.get('as')) {
			case 'offset':
				geometry.offset = readPoint(child);
				break;
			case 'sourcePoint':
				geometry.source = readPoint(child);
				break;
			case 'targetPoint':
				geometry.target = readPoint(child);
				break;
			case 'points':
				geometry.points = child.children.filter((point) => point.name === 'mxPoint').map(readPoint);
				break;
		}
	}
	return geometry;
}

function readSize(element: XmlElement): { width: number; height: number } {
	return { width: readNumber(element, 'width'), height: readNumber(element, 'height') };
}
