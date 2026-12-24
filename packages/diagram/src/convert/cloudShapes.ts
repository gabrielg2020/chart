import { findShape, type Provider, type ShapeDefinition, Shapes } from '@chart/catalogue';
import { AwsNames, AwsPrefixes, GcpNames } from './cloudNames.ts';

type CloudProvider = Extract<Provider, 'aws' | 'gcp'>;

/** Letters and digits only, without the maker's name in front, so spellings compare equal. */
export function simplifyName(name: string): string {
	return name
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
		.replace(/^(?:amazon|aws|google|gcp) (?=.)/, '')
		.replaceAll(' ', '');
}

class NameIndex {
	readonly #byName = new Map<string, ShapeDefinition>();
	/** Slugs of whole services, longest first, to find the service that a part belongs to. */
	readonly #services: string[];

	constructor(private readonly provider: CloudProvider) {
		const own = Shapes.filter((shape) => shape.provider === provider && shape.kind === 'icon');
		for (const shape of own) {
			for (const name of [shape.id.split('.').at(-1) ?? '', shape.name]) {
				const key = simplifyName(name);
				if (!this.#byName.has(key)) this.#byName.set(key, shape);
			}
		}
		this.#services = own
			.map((shape) => shape.id.slice(provider.length + 1))
			.filter((slug) => !slug.includes('.'))
			.sort((a, b) => b.length - a.length);
	}

	withId(id: string): ShapeDefinition | undefined {
		return findShape(`${this.provider}.${id}`) ?? findShape(id);
	}

	withName(name: string): ShapeDefinition | undefined {
		return this.#byName.get(simplifyName(name));
	}

	serviceOf(slug: string): ShapeDefinition | undefined {
		const service = this.#services.find((candidate) => slug.startsWith(`${candidate}-`));
		return service === undefined ? undefined : this.withId(service);
	}
}

const indexes = new Map<CloudProvider, NameIndex>();

function indexOf(provider: CloudProvider): NameIndex {
	let index = indexes.get(provider);
	if (!index) {
		index = new NameIndex(provider);
		indexes.set(provider, index);
	}
	return index;
}

const variantEnding = /(?:_(?:\d+|alt|alternate|resource|icon|light|dark)|\d+)$/;
const mostEndings = 5;
const instanceType = /^(?:ec2_)?(?:[a-z]{1,3}\d+[a-z]*|rdn|trainium|habana_gaudi)(?:_\w+)?$/;

function* otherSpellings(provider: CloudProvider, name: string): Generator<string> {
	if (provider === 'gcp') {
		if (name.startsWith('cloud_')) yield name.slice(6);
		return;
	}
	for (const [from, to] of AwsPrefixes) {
		if (name.startsWith(from)) yield to + name.slice(from.length);
	}
}

/** The catalogue's shape for an icon in one of draw.io's AWS or Google Cloud libraries. */
export function findDrawioIcon(
	provider: CloudProvider,
	drawioName: string,
): ShapeDefinition | undefined {
	const names = provider === 'aws' ? AwsNames : GcpNames;
	const index = indexOf(provider);
	const lookUp = (name: string): ShapeDefinition | undefined => {
		const known = names.get(name);
		return (known === undefined ? undefined : index.withId(known)) ?? index.withName(name);
	};
	const fullName = drawioName.toLowerCase().replaceAll(' ', '_');
	let name = fullName;
	for (let round = 0; round < mostEndings; round += 1) {
		const found =
			lookUp(name) ??
			[...otherSpellings(provider, name)].map(lookUp).find((shape) => shape !== undefined);
		if (found) return found;
		const shorter = name.replace(variantEnding, '');
		if (shorter === name || shorter === '') break;
		name = shorter;
	}
	if (provider === 'aws' && instanceType.test(fullName)) return index.withId('res.ec2-instance');
	return index.serviceOf(name.replaceAll('_', '-'));
}
