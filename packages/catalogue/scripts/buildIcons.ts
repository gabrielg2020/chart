import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import * as simpleIcons from 'simple-icons';
import { type StoredShape, toStoredShape } from '../src/storedShape.ts';
import type { ContainerShape, IconShape, Provider } from '../src/types.ts';
import {
	AwsServices,
	GcpCoreIcons,
	GcpServices,
	type ServiceEntry,
	type ServiceTable,
	SkippedGcpLegacy,
} from './aliases.ts';
import { AwsGeneralIcons, AwsResources, SkippedAwsResources } from './awsResources.ts';
import { Brands } from './brands.ts';
import { brandTiles } from './brandTile.ts';
import { cleanSvg } from './cleanSvg.ts';
import { AwsContainers, type ContainerEntry, GcpContainers } from './containers.ts';
import { type PackFiles, readPacks } from './readPacks.ts';

const packageFolder = resolve(import.meta.dirname, '..');
const iconsFolder = join(packageFolder, 'icons');
const shapesFile = join(packageFolder, 'src/generated/shapes.json');

const awsGroupIcons: Record<string, string> = {
	'AWS-Cloud-logo_32': 'group-cloud',
	'AWS-Cloud-logo_32_Dark': 'group-cloud-dark',
	'AWS-Account_32': 'group-account',
	Region_32: 'group-region',
	'Virtual-private-cloud-VPC_32': 'group-vpc',
	'Public-subnet_32': 'group-public-subnet',
	'Private-subnet_32': 'group-private-subnet',
	'Auto-Scaling-group_32': 'group-auto-scaling-group',
	'EC2-instance-contents_32': 'group-ec2-instance-contents',
	'Spot-Fleet_32': 'group-spot-fleet',
	'AWS-IoT-Greengrass-Deployment_32': 'group-iot-greengrass-deployment',
	'Corporate-data-center_32': 'group-data-centre',
	'Server-contents_32': 'group-server-contents',
};

const gcpGroupIcons: Record<string, string> = {
	cloud_generic: 'group-cloud',
	administration: 'group-organisation',
	project: 'group-project',
};

/**
 * The gap around the middle of the Pub/Sub icon is cut by a mask that relies on a filter. Filters are
 * removed, and not every renderer has them, so the mask is drawn with plain shapes.
 */
const sourceFixes: Record<string, [from: string, to: string]> = {
	pubsub: [
		'<circle class="cls-1" cx="12" cy="12.23" r="3.58"/></mask>',
		'<rect x="4" y="4" width="16" height="14" fill="#fff"/><circle cx="12" cy="12.23" r="3.58" fill="#000"/></mask>',
	],
};

const written = new Map<string, string>();
const shapes: (IconShape | ContainerShape)[] = [];

function writeIcon(provider: Exclude<Provider, 'general'>, name: string, source: string): string {
	const icon = `${provider}/${name}.svg`;
	const svg = cleanSvg(source, `${provider}-${name}`);
	const existing = written.get(icon);
	if (existing !== undefined && existing !== svg) {
		throw new Error(`Two different icons would be written to ${icon}`);
	}
	written.set(icon, svg);
	return icon;
}

function readSource(path: string, key: string): string {
	const source = readFileSync(path, 'utf8');
	const fix = sourceFixes[key];
	if (!fix) {
		return source;
	}
	if (!source.includes(fix[0])) {
		throw new Error(`${key} no longer needs its fix, or needs another`);
	}
	return source.replace(fix[0], fix[1]);
}

function pathOf(files: PackFiles, name: string): string {
	const path = files.get(name);
	if (!path) {
		throw new Error(`${name} is in the tables but not in the pack`);
	}
	return path;
}

function slug(value: string): string {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
}

function toKeywords(name: string, ...lists: (string | undefined)[]): string[] {
	const keywords = lists.flatMap((list) => list?.toLowerCase().split(', ') ?? []);
	return [...new Set(keywords)].filter((keyword) => keyword && keyword !== name.toLowerCase());
}

interface IconDetails {
	id: string;
	name: string;
	category: string;
	keywords: string[];
	size: number;
	icon: string;
	iconDark?: string | undefined;
}

function addIcon(provider: Provider, details: IconDetails): void {
	const shape: IconShape = {
		id: `${provider}.${details.id}`,
		name: details.name,
		provider,
		category: details.category,
		keywords: details.keywords,
		defaultWidth: details.size,
		defaultHeight: details.size,
		kind: 'icon',
		icon: details.icon,
		...(details.iconDark ? { iconDark: details.iconDark } : {}),
	};
	shapes.push(shape);
}

function addContainers(provider: Provider, containers: ContainerEntry[]): void {
	for (const container of containers) {
		shapes.push({ ...container, provider, category: 'Groups', kind: 'container', frame: 'box' });
	}
}

/** Names a pack file the tables do not know yet, so a new service is usable before anyone curates it. */
function guessEntry(file: string): ServiceEntry {
	console.warn(`New in the pack, please add it to the tables: ${file}`);
	const name = file.replace(/^(Amazon|AWS)-/, '').replace(/[-_]+/g, ' ');
	return [slug(name), name];
}

function withNewFiles(table: ServiceTable, files: PackFiles, skipped: string[] = []): ServiceTable {
	const known = new Set([...Object.values(table).flatMap(Object.keys), ...skipped]);
	const extra = [...files.keys()].filter((file) => !known.has(file));
	return extra.length === 0
		? table
		: { ...table, Other: Object.fromEntries(extra.map((file) => [file, guessEntry(file)])) };
}

function addAws(packs: ReturnType<typeof readPacks>): void {
	for (const [file, name] of Object.entries(awsGroupIcons)) {
		writeIcon('aws', name, readSource(pathOf(packs.awsGroups, file), file));
	}
	addContainers('aws', AwsContainers);

	for (const [file, [id, name, keywords]] of Object.entries(AwsGeneralIcons)) {
		addIcon('aws', {
			id: `res.${id}`,
			name,
			category: 'General icons',
			keywords: toKeywords(name, keywords),
			size: 48,
			icon: writeIcon('aws', `res-${id}`, readSource(pathOf(packs.awsGeneral.light, file), file)),
			iconDark: writeIcon(
				'aws',
				`res-${id}-dark`,
				readSource(pathOf(packs.awsGeneral.dark, file), file),
			),
		});
	}

	const marketplace = ['AWS-Marketplace_Light', 'AWS-Marketplace_Dark'];
	const services = withNewFiles(AwsServices, packs.awsServices, marketplace);
	for (const [category, entries] of Object.entries(services)) {
		for (const [file, [id, name, keywords]] of Object.entries(entries)) {
			const official = file.replace(/-&-/g, ' and ').replace(/-/g, ' ');
			addIcon('aws', {
				id,
				name,
				category,
				keywords: toKeywords(name, keywords, official),
				size: 64,
				icon: writeIcon('aws', id, readSource(pathOf(packs.awsServices, file), file)),
			});
		}
	}
	const [light = '', dark = ''] = marketplace.map((file) =>
		readSource(pathOf(packs.awsServices, file), file),
	);
	addIcon('aws', {
		id: 'marketplace',
		name: 'AWS Marketplace',
		category: 'Customer enablement',
		keywords: ['marketplace', 'third-party software', 'google cloud marketplace'],
		size: 64,
		icon: writeIcon('aws', 'marketplace', light),
		iconDark: writeIcon('aws', 'marketplace-dark', dark),
	});

	const resources = withNewFiles({ Known: AwsResources }, packs.awsResources, SkippedAwsResources);
	for (const [file, [id, name, keywords]] of Object.values(resources).flatMap(
		Object.entries<ServiceEntry>,
	)) {
		const path = pathOf(packs.awsResources, file);
		const [, folder = ''] = path.match(/\/Res_([^/]+)\//) ?? [];
		addIcon('aws', {
			id: `res.${id}`,
			name,
			category: `${resourceCategories[folder] ?? folder.replace(/-/g, ' ')} resources`,
			keywords: toKeywords(name, keywords),
			size: 48,
			icon: writeIcon('aws', `res-${id}`, readSource(path, file)),
		});
	}

	for (const [file, path] of packs.awsCategories) {
		const name = categoryName(file);
		addIcon('aws', {
			id: `category.${slug(file)}`,
			name,
			category: 'Category icons',
			keywords: [],
			size: 64,
			icon: writeIcon('aws', `category-${slug(file)}`, readSource(path, file)),
		});
	}
}

const resourceCategories: Record<string, string> = {
	'Application-Integration': 'Application integration',
	'Artificial-Intelligence': 'Artificial intelligence',
	'Business-Applications': 'Business applications',
	Containers: 'Container',
	Databases: 'Database',
	'Developer-Tools': 'Developer tools',
	'Front-End-Web-Mobile': 'Front end and mobile',
	IoT: 'Internet of things',
	'Management-Governance': 'Management',
	'Media-Services': 'Media',
	'Migration-Modernization': 'Migration',
	'Networking-Content-Delivery': 'Networking',
	'Quantum-Technologies': 'Quantum',
	'Security-Identity': 'Security',
};

function categoryName(file: string): string {
	const spelled = file.replace(/ _ /g, ' and ').replace(/&/g, 'and').replace(/-/g, ' ');
	const [first = '', ...rest] = spelled.split(' ');
	const lowered = rest.map((word) => (/^[A-Z][a-z]+$/.test(word) ? word.toLowerCase() : word));
	return [first, ...lowered].join(' ');
}

function gcpIcon(packs: ReturnType<typeof readPacks>, key: string, id: string): string {
	const [source = '', file = ''] = key.split(':');
	if (source === 'category') {
		const path = pathOf(packs.gcpCategories, file);
		return writeIcon('gcp', `category-${slug(file)}`, readSource(path, file));
	}
	const files = source === 'core' ? packs.gcpCore : packs.gcpLegacy;
	return writeIcon('gcp', id, readSource(pathOf(files, file), file));
}

function gcpOfficialName(key: string, name: string): string {
	const [source = '', file = ''] = key.split(':');
	return source === 'category' ? name : file.replace(/_-_|_/g, ' ');
}

function checkGcpTables(packs: ReturnType<typeof readPacks>): void {
	const used = new Set(Object.values(GcpServices).flatMap(Object.keys));
	const skipped = new Set(SkippedGcpLegacy);
	const current = new Set(Object.values(GcpCoreIcons));
	const unused = [
		...[...packs.gcpCore.keys()].map((file) => `core:${file}`),
		...[...packs.gcpLegacy.keys()]
			.filter((file) => !skipped.has(file) && !supersededGcpLegacy.includes(file))
			.map((file) => `legacy:${file}`),
	].filter((key) => !used.has(key));
	if (unused.length > 0 || current.size !== packs.gcpCore.size) {
		throw new Error(`Google Cloud icons with no entry in the tables: ${unused.join(', ')}`);
	}
}

/** Legacy icons of products that now have a better one, their own or that of their category. */
const supersededGcpLegacy: string[] = [
	'anthos',
	'apigee_api_platform',
	'bigquery',
	'cloud_ops',
	'cloud_run',
	'cloud_spanner',
	'cloud_sql',
	'cloud_storage',
	'compute_engine',
	'google_cloud_marketplace',
	'google_kubernetes_engine',
	'looker',
	'security_command_center',
	'vertexai',
];

function addGcp(packs: ReturnType<typeof readPacks>): void {
	checkGcpTables(packs);
	for (const [file, name] of Object.entries(gcpGroupIcons)) {
		writeIcon('gcp', name, readSource(pathOf(packs.gcpLegacy, file), file));
	}
	addContainers('gcp', GcpContainers);

	for (const [category, entries] of Object.entries(GcpServices)) {
		for (const [key, [id, name, keywords]] of Object.entries(entries)) {
			addIcon('gcp', {
				id,
				name,
				category,
				keywords: toKeywords(name, keywords, gcpOfficialName(key, name)),
				size: 64,
				icon: gcpIcon(packs, key, id),
			});
		}
	}
	for (const [file, path] of packs.gcpCategories) {
		addIcon('gcp', {
			id: `category.${slug(file)}`,
			name: categoryName(file),
			category: 'Category icons',
			keywords: [],
			size: 64,
			icon: writeIcon('gcp', `category-${slug(file)}`, readSource(path, file)),
		});
	}
}

function addBrands(): void {
	const bySlug = new Map(Object.values(simpleIcons).map((icon) => [icon.slug, icon]));
	for (const [category, entries] of Object.entries(Brands)) {
		for (const [iconSlug, [id, name, keywords]] of Object.entries(entries)) {
			const icon = bySlug.get(iconSlug);
			if (!icon) {
				console.warn(`simple-icons has no ${iconSlug}`);
				continue;
			}
			const tiles = brandTiles(icon.path, icon.hex);
			addIcon('brand', {
				id,
				name,
				category,
				keywords: toKeywords(name, keywords),
				size: 56,
				icon: writeIcon('brand', id, tiles.light),
				iconDark: tiles.dark ? writeIcon('brand', `${id}-dark`, tiles.dark) : undefined,
			});
		}
	}
}

function checkShapes(): void {
	const ids = shapes.map((shape) => shape.id);
	const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
	if (repeated.length > 0) {
		throw new Error(`Used twice: ${repeated.join(', ')}`);
	}
	const previous = JSON.parse(readFileSync(shapesFile, 'utf8')) as StoredShape[];
	const lost = previous.map((shape) => shape.id).filter((id) => !ids.includes(id));
	if (lost.length > 0) {
		throw new Error(`Charts may use these ids, so they must stay: ${lost.join(', ')}`);
	}
	for (const shape of shapes) {
		for (const icon of [shape.icon, shape.iconDark]) {
			if (icon && !written.has(icon)) {
				throw new Error(`${shape.id} points at ${icon}, which was not written`);
			}
		}
	}
}

function save(): void {
	for (const provider of ['aws', 'gcp', 'brand']) {
		rmSync(join(iconsFolder, provider), { recursive: true, force: true });
	}
	for (const [icon, svg] of written) {
		const path = join(iconsFolder, icon);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, svg);
	}
	const lines = shapes.map((shape) => JSON.stringify(toStoredShape(shape)));
	writeFileSync(shapesFile, `[\n${lines.join(',\n')}\n]\n`);
}

const [packFolder] = process.argv.slice(2);
if (!packFolder) {
	console.error(
		'Usage: npm run build:icons -w @chart/catalogue -- <folder with the unpacked packs>',
	);
	process.exit(1);
}
const packs = readPacks(resolve(process.env.INIT_CWD ?? '.', packFolder));
addAws(packs);
addGcp(packs);
addBrands();
checkShapes();
save();
console.log(`Wrote ${shapes.length} shapes and ${written.size} icons`);
