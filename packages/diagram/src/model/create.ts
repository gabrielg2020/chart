import { getShape } from '@chart/catalogue';
import {
	type ChartDocument,
	type ChartEdge,
	type ChartNode,
	CurrentDocumentVersion,
	type Endpoint,
	type Id,
	type Page,
	type Side,
} from './schema.ts';

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZabcdefghjkmnpqrstvwxyz';
const idLength = 12;

export function newId(): Id {
	const bytes = crypto.getRandomValues(new Uint8Array(idLength));
	return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

export function createNode(fields: Partial<ChartNode> & { shape: string }): ChartNode {
	const shape = getShape(fields.shape);
	return {
		id: newId(),
		x: 0,
		y: 0,
		width: shape.defaultWidth,
		height: shape.defaultHeight,
		text: shape.kind === 'shape' ? shape.defaultText : shape.name,
		parentId: null,
		groupId: null,
		z: 0,
		locked: false,
		style: {},
		notes: '',
		link: null,
		properties: {},
		...fields,
	};
}

export function nodeEndpoint(
	nodeId: Id,
	side: Side | 'auto' = 'auto',
	offset: number | null = null,
): Endpoint {
	return { type: 'node', nodeId, side, offset };
}

/** The same end, with its side and place along it left to the router. */
export function automaticEnd(endpoint: Endpoint): Endpoint {
	return endpoint.type === 'node' ? nodeEndpoint(endpoint.nodeId) : endpoint;
}

export function createEdge(
	fields: Partial<ChartEdge> & { source: Endpoint; target: Endpoint },
): ChartEdge {
	return {
		id: newId(),
		routing: 'orthogonal',
		waypoints: [],
		text: '',
		labelPosition: null,
		startMarker: 'none',
		endMarker: 'arrow',
		z: 0,
		locked: false,
		style: {},
		notes: '',
		link: null,
		...fields,
	};
}

export function createPage(fields: Partial<Page> = {}): Page {
	return { id: newId(), name: 'Page 1', nodes: {}, edges: {}, ...fields };
}

export function createDocument(pages: Page[] = [createPage()]): ChartDocument {
	return { version: CurrentDocumentVersion, pages };
}
