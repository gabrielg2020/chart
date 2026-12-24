import {
	backgroundAt,
	edgeScene,
	inflateRect,
	nodeScene,
	type Page,
	pageBounds,
	paintOrder,
	routePage,
	type Theme,
	Themes,
} from '@chart/diagram';
import { type ReactElement, useMemo } from 'react';
import { classNames } from '../../../components/classNames.ts';
import { Scene } from '../../canvas/PrimitiveView.tsx';
import styles from './dialogs.module.css';

export interface PagePictureProps {
	page: Page;
	theme: Theme;
	/** Shows a chequered background instead of the canvas. */
	transparent?: boolean;
}

const padding = 24;

/** A whole page drawn to fit its box. */
export function PagePicture({ page, theme, transparent }: PagePictureProps): ReactElement {
	const { bounds, scenes } = useMemo(() => {
		const routes = routePage(page);
		const { containers, edges, nodes } = paintOrder(page);
		const lines = edges.flatMap((edge) => {
			const route = routes.get(edge.id);
			if (!route) return [];
			const behind = backgroundAt(containers, route.labelPoint, theme);
			return [{ id: edge.id, ...edgeScene(edge, route, theme, behind) }];
		});
		return {
			bounds: pageBounds(page, routes),
			scenes: [
				...containers.map((node) => ({ key: node.id, items: nodeScene(node, theme) })),
				...lines.map(({ id, line }) => ({ key: id, items: line })),
				...nodes.map((node) => ({ key: node.id, items: nodeScene(node, theme) })),
				...lines.map(({ id, label }) => ({ key: `${id} text`, items: label })),
			],
		};
	}, [page, theme]);

	const style = transparent ? undefined : { background: Themes[theme].canvas };
	const className = classNames(styles.picture, transparent && styles.chequered);
	if (!bounds) {
		return (
			<div className={className} style={{ ...style, color: Themes[theme].inkSoft }}>
				This page is empty
			</div>
		);
	}
	const area = inflateRect(bounds, padding);
	return (
		<div className={className} style={style}>
			<svg
				viewBox={`${area.x} ${area.y} ${area.width} ${area.height}`}
				role="img"
				aria-label={page.name}
				style={{ maxWidth: area.width, maxHeight: area.height }}
			>
				{scenes.map(({ key, items }) => (
					<Scene key={key} primitives={items} />
				))}
			</svg>
		</div>
	);
}
