import type { ReactElement } from 'react';
import { currentPage, useEditor } from '../../state/EditorContext.ts';
import { Section } from '../controls/Section.tsx';
import { countOf } from '../logic/counts.ts';
import styles from './inspector.module.css';

/** Shown while nothing is selected. */
export function ChartSummary(): ReactElement {
	const title = useEditor((state) => state.title);
	const folder = useEditor((state) => state.folder);
	const pages = useEditor((state) => state.document.pages.length);
	const page = useEditor(currentPage);
	const facts: [string, string][] = [
		['Folder', folder ?? 'None'],
		['Pages', String(pages)],
		[
			'This page',
			`${countOf(Object.keys(page.nodes).length, 'shape')}, ${countOf(Object.keys(page.edges).length, 'line')}`,
		],
		['Background', 'Follows the theme'],
	];
	return (
		<Section>
			<h2 className={styles.chartTitle}>{title}</h2>
			<dl className={styles.facts}>
				{facts.map(([name, value]) => (
					<div key={name}>
						<dt>{name}</dt>
						<dd title={value}>{value}</dd>
					</div>
				))}
			</dl>
		</Section>
	);
}
