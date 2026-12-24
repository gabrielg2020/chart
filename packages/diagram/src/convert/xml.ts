export interface XmlElement {
	name: string;
	attributes: ReadonlyMap<string, string>;
	children: XmlElement[];
	/** All the text directly inside, joined together. */
	text: string;
}

/** What may still be read. Reading takes from it, so several documents can share one. */
export interface XmlBudget {
	readonly depth: number;
	elements: number;
	attributes: number;
}

export type XmlProblem = 'malformed' | 'truncated' | 'doctype' | 'too-large';

export class XmlError extends Error {
	readonly code = 'XML_INVALID';

	constructor(
		message: string,
		public readonly problem: XmlProblem,
	) {
		super(message);
		this.name = 'XmlError';
	}
}

const standardEntities: ReadonlyMap<string, string> = new Map([
	['amp', '&'],
	['lt', '<'],
	['gt', '>'],
	['quot', '"'],
	['apos', "'"],
]);

/** The character for a numeric reference such as `#38` or `#x26`, or null when there is none. */
export function numericEntity(reference: string): string | null {
	const match = /^#(?:x([0-9a-f]{1,6})|(\d{1,7}))$/i.exec(reference);
	if (!match) return null;
	const codePoint = match[1] ? Number.parseInt(match[1], 16) : Number(match[2]);
	const isCharacter =
		codePoint > 0 && codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff);
	return isCharacter ? String.fromCodePoint(codePoint) : '\ufffd';
}

/** Anything but the five standard names and numbers is left as it was written. */
function decodeXml(text: string): string {
	if (!text.includes('&')) return text;
	return text.replace(
		/&(#?\w{1,10});/g,
		(whole, name: string) => standardEntities.get(name) ?? numericEntity(name) ?? whole,
	);
}

const openingTag = /<([^\s/>=<"']+)/y;
const attribute = /\s*([^\s=/>"'<]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
const tagEnd = /\s*(\/?)>/y;
const closingTag = /<\/([^\s>]+)\s*>/y;

interface OpenElement extends XmlElement {
	attributes: Map<string, string>;
}

/**
 * Reads the root element of a document. It forgives a stray closing tag, but it refuses a document
 * type and defines no entities, so a small file can never grow into a large one.
 */
export function parseXml(source: string, budget: XmlBudget): XmlElement {
	const open: OpenElement[] = [];
	let root: OpenElement | null = null;
	let position = source.startsWith('\ufeff') ? 1 : 0;

	const match = (pattern: RegExp): RegExpExecArray | null => {
		pattern.lastIndex = position;
		const found = pattern.exec(source);
		if (found) position = pattern.lastIndex;
		return found;
	};
	const skipPast = (end: string): string => {
		const at = source.indexOf(end, position);
		if (at === -1) throw new XmlError(`No ${end} before the end of the file`, 'truncated');
		const skipped = source.slice(position, at);
		position = at + end.length;
		return skipped;
	};
	const addText = (text: string): void => {
		const parent = open.at(-1);
		if (parent) parent.text += text;
	};

	while (position < source.length) {
		const next = source.indexOf('<', position);
		const text = source.slice(position, next === -1 ? source.length : next);
		if (open.length > 0) addText(decodeXml(text));
		else if (text.trim() !== '' && !root) {
			throw new XmlError('Text before the first element', 'malformed');
		}
		if (next === -1) break;
		position = next;

		if (source.startsWith('<!--', position)) {
			position += 4;
			skipPast('-->');
		} else if (source.startsWith('<![CDATA[', position)) {
			position += 9;
			addText(skipPast(']]>'));
		} else if (source.startsWith('<?', position)) {
			skipPast('?>');
		} else if (source.startsWith('<!', position)) {
			throw new XmlError('Document types are not allowed', 'doctype');
		} else if (source.startsWith('</', position)) {
			const closing = match(closingTag);
			if (!closing) throw new XmlError('A closing tag is cut short', 'truncated');
			const index = open.findLastIndex((element) => element.name === closing[1]);
			if (index !== -1) open.length = index;
			if (root && open.length === 0) return root;
		} else {
			const opening = match(openingTag);
			if (!opening) {
				const problem = position + 1 >= source.length ? 'truncated' : 'malformed';
				throw new XmlError(`Unexpected < at ${position}`, problem);
			}
			const element: OpenElement = {
				name: opening[1] as string,
				attributes: new Map(),
				children: [],
				text: '',
			};
			for (let found = match(attribute); found; found = match(attribute)) {
				budget.attributes -= 1;
				if (budget.attributes < 0) throw new XmlError('Too many attributes', 'too-large');
				const name = found[1] as string;
				if (!element.attributes.has(name)) {
					element.attributes.set(name, decodeXml(found[2] ?? found[3] ?? ''));
				}
			}
			const end = match(tagEnd);
			if (!end) {
				const isCut = !source.includes('>', position);
				throw new XmlError(
					`The ${element.name} tag at ${next} does not end`,
					isCut ? 'truncated' : 'malformed',
				);
			}
			budget.elements -= 1;
			if (budget.elements < 0) throw new XmlError('Too many elements', 'too-large');
			open.at(-1)?.children.push(element);
			root ??= element;
			if (end[1] === '/') {
				if (open.length === 0) return root;
				continue;
			}
			open.push(element);
			if (open.length > budget.depth) throw new XmlError('Nested too deeply', 'too-large');
		}
	}
	throw root
		? new XmlError('The file ends before every element is closed', 'truncated')
		: new XmlError('There is no element in the file', 'malformed');
}

export function childElement(element: XmlElement, name: string): XmlElement | undefined {
	return element.children.find((child) => child.name === name);
}
