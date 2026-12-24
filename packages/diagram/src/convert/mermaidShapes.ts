import { findShape, type ShapeDefinition } from '@chart/catalogue';
import { findServiceByName } from './serviceNames.ts';

/** Bracket shapes, longest opening first. A second closing mark gives another shape. */
export const BracketShapes: readonly {
	open: string;
	closers: readonly (readonly [closer: string, shapeId: string])[];
}[] = [
	{ open: '(((', closers: [[')))', 'general.ellipse']] },
	{ open: '([', closers: [['])', 'general.terminator']] },
	{ open: '((', closers: [['))', 'general.ellipse']] },
	{ open: '(-', closers: [['-)', 'general.ellipse']] },
	{ open: '[[', closers: [[']]', 'general.subprocess']] },
	{ open: '[(', closers: [[')]', 'general.database']] },
	{ open: '{{', closers: [['}}', 'general.hexagon']] },
	{
		open: '[/',
		closers: [
			['/]', 'general.data'],
			['\\]', 'general.manual-operation'],
		],
	},
	{
		open: '[\\',
		closers: [
			['\\]', 'general.data'],
			['/]', 'general.manual-operation'],
		],
	},
	{ open: '[', closers: [[']', 'general.rectangle']] },
	{ open: '(', closers: [[')', 'general.rounded']] },
	{ open: '{', closers: [['}', 'general.decision']] },
	{ open: '>', closers: [[']', 'general.rectangle']] },
];

/** Names for `node@{ shape: ... }`, with Mermaid's own aliases. */
const namedShapes: ReadonlyMap<string, string> = new Map(
	Object.entries({
		'general.rectangle':
			'rect proc process rectangle notch-rect card notched-rectangle div-rect div-proc divided-rectangle divided-process st-rect procs processes stacked-rectangle tag-rect tag-proc tagged-rectangle tagged-process odd',
		'general.rounded': 'rounded event',
		'general.terminator': 'stadium pill terminal',
		'general.subprocess':
			'fr-rect subprocess subproc framed-rectangle subroutine lin-rect lin-proc lined-process lined-rectangle shaded-process',
		'general.database': 'cyl cylinder database db lin-cyl disk lined-cylinder',
		'general.queue': 'h-cyl das horizontal-cylinder bow-rect stored-data bow-tie-rectangle',
		'general.ellipse':
			'circle circ ellipse dbl-circ double-circle sm-circ small-circle start fr-circ framed-circle stop f-circ filled-circle junction cross-circ crossed-circle summary',
		'general.decision': 'diam diamond decision question',
		'general.hexagon': 'hex hexagon prepare notch-pent loop-limit notched-pentagon',
		'general.data': 'lean-r lean-right in-out lean-l lean-left out-in',
		'general.manual-operation':
			'trap-t inv-trapezoid manual trapezoid-top trap-b trapezoid priority trapezoid-bottom',
		'general.manual-input': 'sl-rect sloped-rectangle manual-input',
		'general.text': 'text',
		'general.document':
			'doc document lin-doc lined-document tag-doc tagged-document flag paper-tape',
		'general.documents': 'docs documents st-doc stacked-document',
		'general.delay': 'delay half-rounded-rectangle curv-trap curved-trapezoid display',
		'general.triangle': 'tri triangle extract flip-tri flipped-triangle manual-file',
		'general.internal-storage': 'win-pane window-pane internal-storage',
		'general.cloud': 'cloud',
		'general.callout': 'brace brace-l brace-r braces comment',
	}).flatMap(([id, names]) => names.split(' ').map((name): [string, string] => [name, id])),
);

export function findNamedShape(name: string): string | undefined {
	return namedShapes.get(name.toLowerCase());
}

/** The small circles that start and end a flow have no room for text. */
export function isSmallCircle(name: string): boolean {
	return /^(?:sm-circ|small-circle|start|fr-circ|framed-circle|stop|f-circ|filled-circle|junction)$/.test(
		name.toLowerCase(),
	);
}

/** Reads the class names that `toMermaid` writes, such as `aws-lambda` or `aws-res-iam-role`. */
export function findShapeByClass(name: string): ShapeDefinition | undefined {
	return findShape(
		name.replace(/^([a-z]+)-(?:(res|category)-)?/, (_, provider, part) =>
			part ? `${provider}.${part}.` : `${provider}.`,
		),
	);
}

export type Cloud = 'aws' | 'gcp';

const awsRegion = /^(?:us|eu|ap|sa|ca|me|af|il|mx)-(?:gov-)?[a-z]+-\d$/;
const gcpRegion =
	/^(?:us|europe|asia|australia|africa|me|southamerica|northamerica)-[a-z]+\d{1,2}$/;

const containerNames: ReadonlyMap<string, Partial<Record<Cloud, string>>> = new Map(
	Object.entries({
		aws: { aws: 'aws.cloud' },
		'aws cloud': { aws: 'aws.cloud' },
		'amazon web services': { aws: 'aws.cloud' },
		gcp: { gcp: 'gcp.cloud' },
		'google cloud': { gcp: 'gcp.cloud' },
		'google cloud platform': { gcp: 'gcp.cloud' },
	}),
);

/** Names that only mean a frame of one cloud when the rest of the diagram is about that cloud. */
const sharedContainerNames: ReadonlyMap<string, Partial<Record<Cloud, string>>> = new Map(
	Object.entries({
		vpc: { aws: 'aws.vpc', gcp: 'gcp.vpc' },
		'vpc network': { gcp: 'gcp.vpc' },
		'public subnet': { aws: 'aws.public-subnet' },
		'private subnet': { aws: 'aws.private-subnet' },
		subnet: { gcp: 'gcp.subnet' },
		'security group': { aws: 'aws.security-group' },
		'auto scaling group': { aws: 'aws.auto-scaling-group' },
		'aws account': { aws: 'aws.account' },
		region: { aws: 'aws.region', gcp: 'gcp.region' },
		'availability zone': { aws: 'aws.availability-zone' },
		'google cloud project': { gcp: 'gcp.project' },
	}),
);

/** The frame for a subgraph whose title is the name of one, such as `VPC` or `eu-west-2`. */
export function findContainerByTitle(title: string, cloud: Cloud | null): string | undefined {
	const [firstLine = ''] = title.slice(0, 80).split('\n');
	const name = firstLine
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/\([^()]*\)$|\s[-–:]?\s?\d+(?:\.\d+){3}(?:\/\d+)?$/, '')
		.trim();
	const known = containerNames.get(name);
	if (known) return known.aws ?? known.gcp;
	if (awsRegion.test(name)) return 'aws.region';
	if (gcpRegion.test(name)) return 'gcp.region';
	if (/^(?:availability zone|az) [a-c1-3]$/.test(name) && cloud === 'aws') {
		return 'aws.availability-zone';
	}
	return cloud ? sharedContainerNames.get(name)?.[cloud] : undefined;
}

/** The icon for a box whose text, or else whose id, is the name of a cloud service. */
export function findServiceForNode(
	id: string,
	text: string,
	cloud: Cloud | null,
): ShapeDefinition | undefined {
	const [firstLine = ''] = text.slice(0, 80).split('\n');
	const spacedId = id
		.slice(0, 80)
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/[_-]+/g, ' ');
	return (
		findServiceByName(firstLine, cloud) ??
		findServiceByName(firstLine.trimEnd().replace(/\([^()]*\)$/, ''), cloud) ??
		findServiceByName(spacedId, cloud) ??
		findServiceByName(spacedId.replace(/ ?\d+$/, ''), cloud)
	);
}
