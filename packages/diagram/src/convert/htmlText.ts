import { numericEntity } from './xml.ts';

export interface LabelText {
	text: string;
	/** Styling that covers the whole label. Styling of single words is dropped. */
	bold: boolean;
	italic: boolean;
	colour: string | null;
	fontSize: number | null;
	align: string | null;
	/** Has a horizontal rule, the way draw.io separates the parts of a class. */
	hasRule: boolean;
}

const namedEntities: ReadonlyMap<string, string> = new Map(
	Object.entries({
		amp: '&',
		lt: '<',
		gt: '>',
		quot: '"',
		apos: "'",
		nbsp: '\u00a0',
		ensp: ' ',
		emsp: ' ',
		thinsp: ' ',
		shy: '',
		zwnj: '',
		zwj: '',
		ndash: '–',
		mdash: '—',
		hellip: '…',
		bull: '•',
		middot: '·',
		copy: '©',
		reg: '®',
		trade: '™',
		euro: '€',
		pound: '£',
		yen: '¥',
		cent: '¢',
		sect: '§',
		para: '¶',
		deg: '°',
		plusmn: '±',
		times: '×',
		divide: '÷',
		micro: 'µ',
		frac12: '½',
		frac14: '¼',
		sup2: '²',
		sup3: '³',
		laquo: '«',
		raquo: '»',
		lsquo: '‘',
		rsquo: '’',
		ldquo: '“',
		rdquo: '”',
		larr: '←',
		uarr: '↑',
		rarr: '→',
		darr: '↓',
		harr: '↔',
		rArr: '⇒',
		lArr: '⇐',
		le: '≤',
		ge: '≥',
		ne: '≠',
		asymp: '≈',
		infin: '∞',
		sum: '∑',
		radic: '√',
		alpha: 'α',
		beta: 'β',
		gamma: 'γ',
		delta: 'δ',
		lambda: 'λ',
		mu: 'μ',
		pi: 'π',
		sigma: 'σ',
		omega: 'ω',
		check: '✓',
		hearts: '♥',
	}),
);

/** The character for the inside of `&…;`, or null when it is not one that is known. */
export function namedEntity(name: string): string | null {
	return namedEntities.get(name) ?? numericEntity(name);
}

export function decodeHtmlEntities(text: string): string {
	return text.replace(/&(#?\w{1,10});/g, (whole, name: string) => namedEntity(name) ?? whole);
}

const blockTags = new Set([
	'address',
	'blockquote',
	'div',
	'dl',
	'dd',
	'dt',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'li',
	'ol',
	'p',
	'pre',
	'section',
	'table',
	'tr',
	'ul',
]);
const emptyTags = new Set(['br', 'hr', 'img', 'input', 'wbr', 'col', 'meta', 'link']);
const hiddenTags = new Set(['script', 'style', 'title', 'head']);

const deepestStyle = 200;

interface TextState {
	tag: string;
	bold: boolean;
	italic: boolean;
	colour: string | null;
	fontSize: number | null;
	align: string | null;
	isPlain: boolean;
}

const startState: TextState = {
	tag: '',
	bold: false,
	italic: false,
	colour: null,
	fontSize: null,
	align: null,
	isPlain: false,
};

const attributePattern = /(?<![a-z-])([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

/** Sizes of `<font size="1">` to `<font size="7">`, in pixels. */
const fontTagSizes = [10, 13, 16, 18, 24, 32, 48];

function readTagStyle(parent: TextState, tag: string, source: string): TextState {
	const state: TextState = { ...parent, tag };
	if (tag === 'b' || tag === 'strong' || /^h[1-6]$/.test(tag)) state.bold = true;
	if (tag === 'i' || tag === 'em') state.italic = true;
	if (tag === 'pre') state.isPlain = true;
	for (const [, name = '', double, single, bare] of source.matchAll(attributePattern)) {
		const value = decodeHtmlEntities(double ?? single ?? bare ?? '');
		switch (name.toLowerCase()) {
			case 'color':
				state.colour = value;
				break;
			case 'align':
				state.align = value.toLowerCase();
				break;
			case 'size':
				if (tag === 'font') state.fontSize = fontTagSizes[Number(value) - 1] ?? state.fontSize;
				break;
			case 'style':
				readInlineStyle(state, value);
				break;
		}
	}
	return state;
}

function readInlineStyle(state: TextState, css: string): void {
	for (const declaration of css.split(';')) {
		const colon = declaration.indexOf(':');
		if (colon === -1) continue;
		const value = declaration.slice(colon + 1).trim();
		switch (declaration.slice(0, colon).trim().toLowerCase()) {
			case 'color':
				state.colour = value;
				break;
			case 'font-size': {
				const size = /^(\d+(?:\.\d+)?)px$/.exec(value);
				if (size) state.fontSize = Number(size[1]);
				break;
			}
			case 'font-weight':
				state.bold = /^(bold|bolder|[6-9]00)$/.test(value);
				break;
			case 'font-style':
				state.italic = value === 'italic';
				break;
			case 'text-align':
				state.align = value.toLowerCase();
				break;
		}
	}
}

interface Tag {
	name: string;
	isClosing: boolean;
	attributes: string;
	start: number;
	end: number;
}

/** Every tag and comment in order. Walks forward only, so a hostile label costs no extra time. */
function* readTags(html: string): Generator<Tag> {
	const absent = new Set<string>();
	const find = (what: string, from: number): number => {
		if (absent.has(what)) return -1;
		const at = html.indexOf(what, from);
		if (at === -1) absent.add(what);
		return at;
	};
	const findEnd = (from: number): number => {
		const special = /["'>]/g;
		special.lastIndex = from;
		for (let found = special.exec(html); found; found = special.exec(html)) {
			if (found[0] === '>') return found.index;
			const close = find(found[0], special.lastIndex);
			if (close !== -1) special.lastIndex = close + 1;
		}
		return -1;
	};
	const tagStart = /<(?:!--|(\/?)([a-z][a-z0-9]*))/gi;
	let position = 0;
	for (;;) {
		tagStart.lastIndex = position;
		const match = tagStart.exec(html);
		if (!match) return;
		const nameEnd = tagStart.lastIndex;
		const isComment = match[2] === undefined;
		const close = isComment ? find('-->', nameEnd) : findEnd(nameEnd);
		if (close === -1) return;
		position = close + (isComment ? 3 : 1);
		yield {
			name: match[2]?.toLowerCase() ?? '',
			isClosing: match[1] === '/',
			attributes: isComment ? '' : html.slice(nameEnd, close),
			start: match.index,
			end: position,
		};
	}
}

/** Turns the HTML of a label into plain text, keeping its line breaks. */
export function htmlToText(html: string): LabelText {
	const lines: string[] = [];
	let line = '';
	/** Kept apart, because asking the line itself would copy it whole each time. */
	let isSpaced = false;
	let hasRule = false;
	const states: TextState[] = [startState];
	let whole: TextState | null = null;

	const append = (text: string): void => {
		if (text === '') return;
		line += text;
		isSpaced = text.endsWith(' ');
	};
	const endLine = (): void => {
		lines.push(line.trimEnd());
		line = '';
		isSpaced = false;
	};
	const addText = (raw: string): void => {
		const state = states.at(-1) as TextState;
		if (raw === '' || hiddenTags.has(state.tag)) return;
		const text = decodeHtmlEntities(state.isPlain ? raw : raw.replace(/[ \t\r\n\f]+/g, ' '));
		if (state.isPlain) {
			const [first = '', ...rest] = text.split('\n');
			append(first);
			for (const next of rest) {
				endLine();
				append(next);
			}
		} else {
			append(line === '' || isSpaced ? text.replace(/^ /, '') : text);
		}
		if (text.trim() !== '') whole = whole ? sharedStyle(whole, state) : state;
	};

	let position = 0;
	for (const tag of readTags(html)) {
		addText(html.slice(position, tag.start));
		position = tag.end;
		if (tag.name === 'br') {
			endLine();
			continue;
		}
		if (tag.name === 'hr') {
			if (line !== '') endLine();
			hasRule = true;
			continue;
		}
		if (blockTags.has(tag.name) && line !== '') endLine();
		if (tag.isClosing) {
			const index = states.findLastIndex((state) => state.tag === tag.name);
			if (index > 0) states.length = index;
			if ((tag.name === 'td' || tag.name === 'th') && line !== '') append(' ');
		} else if (tag.name !== '' && !emptyTags.has(tag.name) && states.length < deepestStyle) {
			states.push(readTagStyle(states.at(-1) as TextState, tag.name, tag.attributes));
			if (tag.name === 'li') append('• ');
		}
	}
	addText(html.slice(position));
	if (line !== '') endLine();

	const text = lines.join('\n').replaceAll('\u00a0', ' ').trimEnd().replace(/^\n+/, '');
	const { bold, italic, colour, fontSize, align } = whole ?? startState;
	return { text, bold, italic, colour, fontSize, align, hasRule };
}

function sharedStyle(a: TextState, b: TextState): TextState {
	return {
		...a,
		bold: a.bold && b.bold,
		italic: a.italic && b.italic,
		colour: a.colour === b.colour ? a.colour : null,
		fontSize: a.fontSize === b.fontSize ? a.fontSize : null,
		align: a.align === b.align ? a.align : null,
	};
}
