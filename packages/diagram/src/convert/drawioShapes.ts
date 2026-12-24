import { findShape, Shapes } from '@chart/catalogue';
import { findDrawioIcon, simplifyName } from './cloudShapes.ts';
import type { DrawioStyle } from './drawioStyle.ts';
import { findServiceByName } from './serviceNames.ts';

export interface ShapeMatch {
	shapeId: string;
	/** What draw.io calls the shape, when the catalogue has nothing like it. */
	unknownName?: string;
	/** Colours that only mean the shape has not been recoloured. */
	stock?: ReadonlySet<string>;
}

const outlines: ReadonlyMap<string, string> = new Map(
	Object.entries({
		'': 'rectangle',
		rect: 'rectangle',
		rectangle: 'rectangle',
		label: 'rectangle',
		actor: 'person',
		umlActor: 'person',
		callout: 'callout',
		cloud: 'cloud',
		cylinder: 'database',
		cylinder2: 'database',
		cylinder3: 'database',
		datastore: 'database',
		delay: 'delay',
		document: 'document',
		doubleEllipse: 'ellipse',
		ellipse: 'ellipse',
		hexagon: 'hexagon',
		internalStorage: 'internal-storage',
		manualInput: 'manual-input',
		note: 'note',
		note2: 'note',
		parallelogram: 'data',
		process: 'subprocess',
		process2: 'subprocess',
		rhombus: 'decision',
		tape: 'document',
		text: 'text',
		trapezoid: 'manual-operation',
		triangle: 'triangle',
		'mxgraph.basic.rect': 'rectangle',
		'mxgraph.basic.ellipse': 'ellipse',
		'mxgraph.flowchart.data': 'data',
		'mxgraph.flowchart.database': 'database',
		'mxgraph.flowchart.decision': 'decision',
		'mxgraph.flowchart.delay': 'delay',
		'mxgraph.flowchart.direct_data': 'queue',
		'mxgraph.flowchart.document': 'document',
		'mxgraph.flowchart.document2': 'document',
		'mxgraph.flowchart.extract_or_measurement': 'triangle',
		'mxgraph.flowchart.internal_storage': 'internal-storage',
		'mxgraph.flowchart.manual_input': 'manual-input',
		'mxgraph.flowchart.manual_operation': 'manual-operation',
		'mxgraph.flowchart.multi-document': 'documents',
		'mxgraph.flowchart.on-page_reference': 'ellipse',
		'mxgraph.flowchart.paper_tape': 'document',
		'mxgraph.flowchart.predefined_process': 'subprocess',
		'mxgraph.flowchart.preparation': 'hexagon',
		'mxgraph.flowchart.process': 'process',
		'mxgraph.flowchart.start_1': 'ellipse',
		'mxgraph.flowchart.start_2': 'ellipse',
		'mxgraph.flowchart.stored_data': 'queue',
		'mxgraph.flowchart.terminator': 'terminator',
	}),
);

const neutralGroupColours = [
	'#232f3e',
	'#232f3d',
	'#242f3e',
	'#545b64',
	'#5a6c86',
	'#7d8998',
	'#858b94',
	'#879196',
	'#aab7b8',
	'#b6babf',
	'#e8e8e8',
	'#ffffff',
];

function group(shapeId: string, ...colours: string[]): ShapeMatch {
	return { shapeId, stock: new Set([...neutralGroupColours, ...colours]) };
}

const awsGroups: ReadonlyMap<string, ShapeMatch> = new Map(
	Object.entries({
		group_account: group('aws.account', '#cd2264', '#e7157b'),
		group_auto_scaling_group: group('aws.auto-scaling-group', '#d86613', '#ed7100', '#ecefef'),
		group_availability_zone: group('aws.availability-zone', '#147eba'),
		group_aws_cloud: group('aws.cloud'),
		group_aws_cloud_alt: group('aws.cloud'),
		group_aws_step_functions_workflow: group('aws.step-functions-workflow', '#cd2264', '#e7157b'),
		group_corporate_data_center: group('aws.data-centre'),
		group_ec2_instance_contents: group('aws.ec2-instance-contents', '#d86613', '#ed7100'),
		group_iot_greengrass: group('aws.iot-greengrass-deployment', '#7aa116', '#3f8624'),
		group_iot_greengrass_deployment: group('aws.iot-greengrass-deployment', '#7aa116', '#3f8624'),
		group_on_premise: group('aws.server-contents'),
		group_private_subnet: group('aws.private-subnet', '#00a4a6', '#147eba', '#e6f6f7'),
		group_public_subnet: group('aws.public-subnet', '#7aa116', '#248814', '#f2f6e8'),
		group_region: group('aws.region', '#00a4a6', '#147eba'),
		group_spot_fleet: group('aws.spot-fleet', '#d86613', '#ed7100'),
		group_subnet: group('aws.private-subnet', '#00a4a6', '#147eba'),
		group_vpc: group('aws.vpc', '#8c4fff', '#248814'),
		group_vpc2: group('aws.vpc', '#8c4fff', '#248814'),
	}),
);

const publicSubnet = group('aws.public-subnet', '#7aa116', '#248814', '#f2f6e8', '#e9f3e6');
const privateSubnet = group(
	'aws.private-subnet',
	'#00a4a6',
	'#147eba',
	'#e6f6f7',
	'#e6f2f8',
	'#007dbc',
);
const securityGroup = group('aws.security-group', '#dd344c', '#dd3522');

function matchAwsGroup(style: DrawioStyle, label: string): ShapeMatch {
	const icon = (style.get('grIcon') ?? '').split('.').at(-1) ?? '';
	// Subnets are drawn with the padlock of a security group, and only their colour tells them apart.
	if (icon === 'group_security_group') {
		const colours = `${style.get('strokeColor')} ${style.get('fontColor')}`.toLowerCase();
		if (/#7aa116|#248814/.test(colours)) return publicSubnet;
		return /#00a4a6|#147eba|#007dbc/.test(colours) ? privateSubnet : securityGroup;
	}
	if (icon === 'group_on_premise' && /prem/i.test(label)) return group('aws.data-centre');
	return awsGroups.get(icon) ?? { shapeId: 'general.container' };
}

const iconTextColours = new Set(['#232f3e', '#232f3d', '#424242', '#999999', '#9e9e9e']);

/** `mxgraph.aws4.lambda` becomes the library and the name. */
function splitLibrary(name: string): { provider: 'aws' | 'gcp'; icon: string } | null {
	const match = /^mxgraph\.(aws|gcp)\w*\.(.+)$/.exec(name);
	return match ? { provider: match[1] as 'aws' | 'gcp', icon: match[2] as string } : null;
}

const wrapperShapes = /^(?:resourceIcon|productIcon|hexIcon)$/;

function matchCloudShape(
	provider: 'aws' | 'gcp',
	icon: string,
	style: DrawioStyle,
	label: string,
): ShapeMatch {
	if (provider === 'aws' && /^group(?:Center2?)?$/.test(icon)) return matchAwsGroup(style, label);
	let name = icon;
	if (wrapperShapes.test(icon)) {
		const inner = style.get('resIcon') ?? style.get('prIcon') ?? '';
		name = splitLibrary(inner)?.icon ?? inner;
	}
	const shape = name === '' ? undefined : findDrawioIcon(provider, name);
	if (shape) return { shapeId: shape.id, stock: iconTextColours };
	return { shapeId: 'general.rectangle', unknownName: name.replaceAll('_', ' ') || icon };
}

let brandIds: Map<string, string> | null = null;

function brandNames(): ReadonlyMap<string, string> {
	if (!brandIds) {
		const brands = Shapes.filter((shape) => shape.provider === 'brand');
		brandIds = new Map(
			brands.flatMap(({ id, name }) => [
				[simplifyName(name), id],
				[simplifyName(id.slice(6)), id],
			]),
		);
	}
	return brandIds;
}

function matchPicture(source: string, label: string): ShapeMatch {
	const isFile = !source.startsWith('data:');
	const file = isFile ? (source.split(/[?#]/)[0]?.split('/').at(-1) ?? '') : '';
	const name = file.replace(/\.\w+$/, '').replace(/(?:^Arch_|_\d+$)/g, '');
	const hint = /aws|amazon/i.test(source) ? 'aws' : /gcp|google/i.test(source) ? 'gcp' : null;
	const firstLine = label.split('\n')[0] ?? '';
	const service =
		(hint && name ? findDrawioIcon(hint, name) : undefined) ??
		findServiceByName(label.replaceAll('\n', ' '), hint) ??
		findServiceByName(firstLine, hint);
	if (service) return { shapeId: service.id, stock: iconTextColours };
	const wanted = new Set([name, firstLine].map(simplifyName).filter(Boolean));
	const brand = [...wanted].map((key) => brandNames().get(key)).find((id) => id !== undefined);
	if (brand) return { shapeId: brand, stock: iconTextColours };
	return { shapeId: 'general.rectangle', unknownName: name || 'picture' };
}

/** Finds the catalogue shape for a draw.io shape. `label` is its text, for pictures without a name. */
export function matchDrawioShape(style: DrawioStyle, label: string): ShapeMatch {
	const name = style.shape;
	if (name === 'image' || name === 'icon') return matchPicture(style.get('image') ?? '', label);
	const cloud = splitLibrary(name);
	if (cloud) return matchCloudShape(cloud.provider, cloud.icon, style, label);
	const outline = outlines.get(name);
	if (outline === undefined) {
		return {
			shapeId: 'general.rectangle',
			unknownName: name.replace(/^mxgraph\./, '').replaceAll('_', ' '),
		};
	}
	if (outline !== 'rectangle' || !style.flag('rounded')) return { shapeId: `general.${outline}` };
	const isPill = !style.flag('absoluteArcSize') && (style.number('arcSize') ?? 0) >= 40;
	return { shapeId: isPill ? 'general.terminator' : 'general.rounded' };
}

/** Frames that AWS diagrams draw as plain rectangles, told apart by their colour. */
export function matchPlainFrame(style: DrawioStyle, isDashed: boolean): ShapeMatch {
	const stroke = style.get('strokeColor')?.toLowerCase() ?? '';
	const has = (id: string): boolean => findShape(id) !== undefined;
	if (stroke === '#147eba' && isDashed && has('aws.availability-zone')) {
		return group('aws.availability-zone', '#147eba');
	}
	if ((stroke === '#dd3522' || stroke === '#dd344c') && !isDashed && has('aws.security-group')) {
		return securityGroup;
	}
	return {
		shapeId: isDashed ? 'general.boundary' : 'general.container',
		stock: new Set(stroke === '#5a6c86' ? ['#5a6c86'] : []),
	};
}
