import type { Marker, RoutingStyle } from '@chart/diagram';

export const MarkerLabels: Record<Marker, string> = {
	none: 'None',
	arrow: 'Arrow',
	'open-arrow': 'Open arrow',
	triangle: 'Hollow triangle',
	circle: 'Dot',
	'open-circle': 'Circle',
	diamond: 'Diamond',
	'open-diamond': 'Hollow diamond',
	one: 'One',
	many: 'Many',
	'zero-or-one': 'None or one',
	'one-or-many': 'One or many',
	'zero-or-many': 'None or many',
};

/** Everyday ends first, then the ones for database diagrams. */
export const MarkerOrder = Object.keys(MarkerLabels) as Marker[];

export const RoutingLabels: Record<RoutingStyle, string> = {
	orthogonal: 'Right angles',
	straight: 'Straight',
	curved: 'Curved',
};
