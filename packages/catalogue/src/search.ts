import type { Provider, ShapeDefinition } from './types.ts';

export interface ShapeSearchOptions {
	provider?: Provider;
	kind?: ShapeDefinition['kind'];
	limit?: number;
	/**
	 * For a query that is finished, not one still being typed. A single word then leaves out shapes
	 * that only have part of it, such as a notebook for `note`, when others have all of it.
	 */
	wholeWords?: boolean;
}

/** Everything a shape can be found by, worked out once for each shape. */
interface SearchEntry {
	name: Phrase;
	slug: Phrase;
	keywords: Phrase[];
	category: string[];
	provider: Provider;
	/** A part of a service, such as a bucket, or the icon of a whole category. */
	isPart: boolean;
}

interface Phrase {
	words: string[];
	/** Without spaces, so that `pub/sub`, `pub sub` and `pubsub` are the same. */
	joined: string;
}

const providerWords = new Map<string, Provider>([
	['aws', 'aws'],
	['amazon', 'aws'],
	['gcp', 'gcp'],
	['google', 'gcp'],
]);

const fillerWords = new Set(['a', 'an', 'the', 'of', 'for', 'and', 'with', 'in', 'on', 'to']);

const partPenalty = 80;

function words(value: string): string[] {
	return value
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
}

function phrase(parts: string[]): Phrase {
	return { words: parts, joined: parts.join('') };
}

function withoutProvider(parts: string[]): string[] {
	const rest = parts.filter((word) => !providerWords.has(word));
	return rest.length > 0 ? rest : parts;
}

const entries = new WeakMap<ShapeDefinition, SearchEntry>();

function entryFor(shape: ShapeDefinition): SearchEntry {
	const known = entries.get(shape);
	if (known) {
		return known;
	}
	const [, ...idParts] = shape.id.split('.');
	const entry: SearchEntry = {
		name: phrase(words(shape.name)),
		slug: phrase(words(idParts.at(-1) ?? '')),
		keywords: shape.keywords.map((keyword) => phrase(withoutProvider(words(keyword)))),
		category: words(shape.category),
		provider: shape.provider,
		isPart: idParts.length > 1,
	};
	entries.set(shape, entry);
	return entry;
}

const exactName = 300;

/** How well the whole query fits a name. Keywords run from a service's own names to its rivals. */
function scorePhrase(query: Phrase, entry: SearchEntry): number {
	const named = [entry.name, entry.slug];
	if (named.some((name) => name.joined === query.joined)) return exactName;
	const position = entry.keywords.findIndex((keyword) => keyword.joined === query.joined);
	if (position >= 0) return 240 - Math.min(position, 10) * 3;
	if (query.joined.length < 2) return 0;
	if (named.some((name) => name.joined.startsWith(query.joined))) return 160;
	return entry.keywords.some((keyword) => keyword.joined.startsWith(query.joined)) ? 90 : 0;
}

/** How well one word of the query fits, or 0 when it does not. */
function scoreTerm(term: string, entry: SearchEntry): number {
	const nameWords = [...entry.name.words, ...entry.slug.words];
	if (entry.slug.joined === term || entry.name.joined === term) return 100;
	if (entry.keywords.some((keyword) => keyword.joined === term)) return 85;
	if (nameWords.includes(term)) return 80;
	if (entry.keywords.some((keyword) => keyword.words.includes(term))) return 60;
	if (providerWords.get(term) === entry.provider) return 60;
	if (nameWords.some((word) => word.startsWith(term))) return 50;
	if (entry.keywords.some((keyword) => keyword.words.some((word) => word.startsWith(term)))) {
		return 35;
	}
	if (term.length >= 3 && (entry.name.joined.includes(term) || entry.slug.joined.includes(term))) {
		return 20;
	}
	return entry.category.some((word) => word.startsWith(term)) ? 10 : 0;
}

/** Whether the shape has this word itself, or its plural, rather than one that starts with it. */
function hasWord(term: string, { name, slug, keywords }: SearchEntry): boolean {
	const forms = [term, `${term}s`, `${term}es`];
	return [name, slug, ...keywords].some(
		(known) => forms.includes(known.joined) || known.words.some((word) => forms.includes(word)),
	);
}

interface Query {
	terms: string[];
	phrases: Phrase[];
}

function readQuery(query: string): Query {
	const all = words(query);
	const useful = all.filter((word) => !fillerWords.has(word));
	const terms = useful.length > 0 ? useful : all;
	return { terms, phrases: [phrase(all), phrase(withoutProvider(all))] };
}

function mean(values: number[]): number {
	return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** The score of a shape, or 0 when too few words of the query fit it. */
function scoreShape(entry: SearchEntry, query: Query, needed: number): number {
	const whole = Math.max(...query.phrases.map((candidate) => scorePhrase(candidate, entry)));
	const scores = query.terms.map((term) => scoreTerm(term, entry));
	const found = scores.filter((score) => score > 0).length;
	if (whole === 0 && found < needed) {
		return 0;
	}
	const byWord = whole === exactName ? 100 : mean(scores);
	return Math.max(1, whole + byWord - (entry.isPart ? partPenalty : 0));
}

/** One letter missing, added, changed or swapped with the next one. */
function isOneSlipAway(typed: string, word: string): boolean {
	if (Math.abs(typed.length - word.length) > 1) return false;
	let start = 0;
	while (start < typed.length && typed[start] === word[start]) start++;
	const [typedRest, wordRest] = [typed.slice(start), word.slice(start)];
	return (
		typedRest.slice(1) === wordRest.slice(1) ||
		typedRest === wordRest.slice(1) ||
		typedRest.slice(1) === wordRest ||
		(typedRest.slice(2) === wordRest.slice(2) &&
			typedRest[0] === wordRest[1] &&
			typedRest[1] === wordRest[0])
	);
}

function correctSpelling(query: Query, shapes: ShapeDefinition[]): Query | null {
	const vocabulary = new Set(
		shapes.flatMap((shape) => {
			const { name, keywords } = entryFor(shape);
			return [...name.words, ...keywords.flatMap((keyword) => keyword.words)];
		}),
	);
	const terms = query.terms.map((term) => {
		if (term.length < 4 || vocabulary.has(term)) return term;
		return [...vocabulary].find((word) => isOneSlipAway(term, word)) ?? term;
	});
	const changed = terms.some((term, index) => term !== query.terms[index]);
	return changed ? { terms, phrases: [phrase(terms), phrase(withoutProvider(terms))] } : null;
}

function rank(shapes: ShapeDefinition[], query: Query, needed: number): ShapeDefinition[] {
	return shapes
		.map((shape) => ({ shape, score: scoreShape(entryFor(shape), query, needed) }))
		.filter((match) => match.score > 0)
		.sort((a, b) => b.score - a.score)
		.map((match) => match.shape);
}

/**
 * Best match first. Shapes that score the same stay in the order of the list, which has the most used
 * ones first. When nothing fits every word, a misspelt word is corrected, then half the words will do.
 */
export function searchShapeList(
	shapes: ShapeDefinition[],
	query: string,
	options: ShapeSearchOptions = {},
): ShapeDefinition[] {
	const candidates = shapes.filter(
		(shape) =>
			(!options.provider || shape.provider === options.provider) &&
			(!options.kind || shape.kind === options.kind),
	);
	const wanted = readQuery(query);
	if (wanted.terms.length === 0) {
		return candidates.slice(0, options.limit);
	}
	let matches = rank(candidates, wanted, wanted.terms.length);
	if (matches.length === 0) {
		const corrected = correctSpelling(wanted, candidates) ?? wanted;
		matches = rank(candidates, corrected, corrected.terms.length);
		if (matches.length === 0 && corrected.terms.length > 1) {
			matches = rank(candidates, corrected, Math.ceil(corrected.terms.length / 2));
		}
	}
	const [word, ...others] = wanted.terms as [string, ...string[]];
	if (options.wholeWords && others.length === 0) {
		const whole = matches.filter((shape) => hasWord(word, entryFor(shape)));
		if (whole.length > 0) matches = whole;
	}
	return matches.slice(0, options.limit);
}
