import type { ChartEdge, ChartNode, Page, RouteMap } from '@chart/diagram';
import { nodeRect } from '@chart/diagram';
import { ExternalLink } from 'lucide-react';
import type { ReactElement } from 'react';
import { useViewport } from '../state/EditorContext.ts';
import { toScreenPoint } from '../state/viewport.ts';
import styles from './Badges.module.css';
import { OwnPointerAttribute } from './PointerHandler.ts';

const smallestZoom = 0.4;

/** A small button on the corner of everything that links somewhere. */
export function Badges({ page, routes }: { page: Page; routes: RouteMap }): ReactElement | null {
	const viewport = useViewport((state) => state.viewport);
	const linked = [...Object.values(page.nodes), ...Object.values(page.edges)].filter(
		(element) => element.link !== null,
	);
	if (linked.length === 0 || viewport.zoom < smallestZoom) return null;
	return (
		<div className={styles.badges} {...{ [OwnPointerAttribute]: '' }}>
			{linked.map((element) => {
				const corner = cornerOf(element, routes);
				if (!corner) return null;
				const { x, y } = toScreenPoint(viewport, corner);
				return (
					<a
						key={element.id}
						href={element.link ?? undefined}
						target="_blank"
						rel="noopener noreferrer"
						tabIndex={-1}
						className={styles.badge}
						style={{ left: x, top: y }}
						title={element.link ?? undefined}
						aria-label={`Open link${element.text ? ` for ${element.text}` : ''}`}
					>
						<ExternalLink size={11} aria-hidden />
					</a>
				);
			})}
		</div>
	);
}

function cornerOf(
	element: ChartNode | ChartEdge,
	routes: RouteMap,
): { x: number; y: number } | null {
	if ('shape' in element) {
		const rect = nodeRect(element);
		return { x: rect.x + rect.width, y: rect.y };
	}
	const route = routes.get(element.id);
	const middle = route?.points[Math.floor(route.points.length / 2)];
	return middle ?? null;
}
