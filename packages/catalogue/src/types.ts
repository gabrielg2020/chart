export const GeometryNames = [
	'rectangle',
	'rounded',
	'pill',
	'ellipse',
	'diamond',
	'parallelogram',
	'trapezoid',
	'hexagon',
	'triangle',
	'cylinder',
	'queue',
	'document',
	'documents',
	'cloud',
	'note',
	'callout',
	'predefined-process',
	'internal-storage',
	'manual-input',
	'delay',
	'person',
	'table',
	'text',
] as const;
export type GeometryName = (typeof GeometryNames)[number];

export const Providers = ['general', 'aws', 'gcp', 'brand'] as const;
export type Provider = (typeof Providers)[number];

interface ShapeBase {
	/** Stable identifier stored in charts, such as `aws.lambda`. Never rename one. */
	id: string;
	name: string;
	provider: Provider;
	category: string;
	/** Other names people search for, in lower case. */
	keywords: string[];
	defaultWidth: number;
	defaultHeight: number;
}

/** Drawn as an outline with its text inside. */
export interface OutlineShape extends ShapeBase {
	kind: 'shape';
	geometry: GeometryName;
	/** Text a new shape starts with. */
	defaultText: string;
}

/** Drawn as a picture with its text underneath. */
export interface IconShape extends ShapeBase {
	kind: 'icon';
	/** Path below the icons folder, such as `aws/lambda.svg`. */
	icon: string;
	/** Used on a dark canvas when the normal icon would disappear. */
	iconDark?: string;
}

/** Drawn as a frame that other shapes sit inside. */
export interface ContainerShape extends ShapeBase {
	kind: 'container';
	icon?: string;
	iconDark?: string;
	frame: 'box' | 'swimlane-horizontal' | 'swimlane-vertical';
	/** Border and title colour. */
	accent: string;
	/** Used instead of `accent` on a dark canvas, when the normal one is too dark to see. */
	accentDark?: string;
	strokeStyle: 'solid' | 'dashed' | 'dotted';
	/** Faint background, or null for none. */
	tint: string | null;
}

export type ShapeDefinition = OutlineShape | IconShape | ContainerShape;
