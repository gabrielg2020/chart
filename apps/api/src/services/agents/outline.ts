import type { Chart } from '@chart/contract';
import {
	type ChartEdge,
	type ChartNode,
	childNodes,
	type Endpoint,
	nodeOuterRect,
	type Page,
	pageBounds,
} from '@chart/diagram';

function quote(text: string): string {
	return JSON.stringify(text);
}

function extras(fields: Record<string, unknown>): string {
	const kept = Object.entries(fields).filter(([, value]) => {
		if (value === null || value === undefined || value === '' || value === false) return false;
		return typeof value !== 'object' || Object.keys(value).length > 0;
	});
	return kept.length > 0 ? ` ${JSON.stringify(Object.fromEntries(kept))}` : '';
}

function round(value: number): number {
	return Math.round(value * 10) / 10;
}

function describeNode(node: ChartNode): string {
	const { style, notes, link, properties, locked, groupId } = node;
	const outer = nodeOuterRect(node);
	const label =
		outer.width > node.width || outer.height > node.height
			? ` (${Math.round(outer.width)}x${Math.round(outer.height)} with its label)`
			: '';
	const place = `at ${round(node.x)},${round(node.y)} size ${round(node.width)}x${round(node.height)}${label}`;
	return `${node.id} | ${node.shape} | ${quote(node.text)} | ${place}${extras({ style, notes, link, properties, locked, groupId })}`;
}

function describeEnd(endpoint: Endpoint): string {
	if (endpoint.type === 'point') return `(${round(endpoint.x)},${round(endpoint.y)})`;
	return endpoint.side === 'auto' ? endpoint.nodeId : `${endpoint.nodeId}.${endpoint.side}`;
}

export function describeEnds({ source, target }: ChartEdge): string {
	return `${describeEnd(source)} -> ${describeEnd(target)}`;
}

function describeEdge(edge: ChartEdge): string {
	const { style, notes, link, locked, startMarker, endMarker, routing, waypoints, labelPosition } =
		edge;
	const more = extras({
		style,
		notes,
		link,
		locked,
		startMarker: startMarker === 'none' ? null : startMarker,
		endMarker: endMarker === 'arrow' ? null : endMarker,
		routing: routing === 'orthogonal' ? null : routing,
		bendsSetByHand: waypoints.length || null,
		labelPosition,
	});
	const text = edge.text ? ` | ${quote(edge.text)}` : '';
	return `${edge.id} | ${describeEnds(edge)}${text}${more}`;
}

function byPosition(a: ChartNode, b: ChartNode): number {
	return a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : 1);
}

export function outlinePage(page: Page): string {
	const nodes = Object.values(page.nodes);
	const edges = Object.values(page.edges);
	const bounds = pageBounds(page);
	const size = bounds ? `, covering ${Math.round(bounds.width)}x${Math.round(bounds.height)}` : '';
	const lines = [
		`Page ${quote(page.name)} (id ${page.id}): ${nodes.length} shapes, ${edges.length} lines${size}`,
	];
	const addBranch = (parentId: string | null, depth: number): void => {
		for (const node of childNodes(page, parentId).sort(byPosition)) {
			lines.push(`${'  '.repeat(depth)}${describeNode(node)}`);
			addBranch(node.id, depth + 1);
		}
	};
	if (nodes.length > 0) {
		lines.push('', 'Shapes: id | shape | text | place. Indented ones are inside the one above.');
		addBranch(null, 0);
	}
	if (edges.length > 0) lines.push('', 'Lines: id | from -> to | text', ...edges.map(describeEdge));
	return lines.join('\n');
}

export function chartUrl(publicUrl: string, chartId: string): string {
	return new URL(`/charts/${chartId}`, publicUrl).href;
}

export function outlineChart(chart: Chart, publicUrl: string, page?: Page): string {
	const pages = page ? [page] : chart.document.pages;
	const folder = chart.folder ? `, folder ${quote(chart.folder)}` : '';
	const by = chart.lastEditedBy.kind === 'owner' ? 'the owner' : chart.lastEditedBy.name;
	return [
		`${quote(chart.title)} (id ${chart.id}${folder}). Last changed ${chart.updatedAt} by ${by}.`,
		chartUrl(publicUrl, chart.id),
		...pages.map((each) => `\n${outlinePage(each)}`),
	].join('\n');
}
