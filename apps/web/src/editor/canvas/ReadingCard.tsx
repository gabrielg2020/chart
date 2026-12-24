import { getShape } from '@chart/catalogue';
import type { Page } from '@chart/diagram';
import { ExternalLink } from 'lucide-react';
import type { ReactElement } from 'react';
import { useEditor } from '../state/EditorContext.ts';
import { OwnPointerAttribute } from './PointerHandler.ts';
import styles from './ReadingCard.module.css';
import { describeElement } from './reading.ts';

/** Notes, details and the link of whatever is selected, for someone who can only look. */
export function ReadingCard({ page }: { page: Page }): ReactElement | null {
	const id = useEditor(({ readOnly, selection }) => {
		const [only] = selection;
		return readOnly && selection.size === 1 && only !== undefined ? only : null;
	});
	if (id === null) return null;
	const node = page.nodes[id];
	const element = node ?? page.edges[id];
	if (!element) return null;
	const properties = Object.entries(node?.properties ?? {});
	if (element.notes === '' && element.link === null && properties.length === 0) return null;
	const title = node ? describeElement(node, getShape(node.shape).name) : element.text || 'Line';
	return (
		<aside
			className={styles.card}
			aria-label="Details"
			{...{ [OwnPointerAttribute]: '' }}
			onWheel={(event) => event.stopPropagation()}
		>
			<h2 className={styles.title}>{title}</h2>
			{element.notes !== '' && <p className={styles.notes}>{element.notes}</p>}
			{properties.length > 0 && (
				<dl className={styles.properties}>
					{properties.map(([name, value]) => (
						<div key={name}>
							<dt>{name}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
			)}
			{element.link !== null && (
				<a href={element.link} target="_blank" rel="noopener noreferrer" className={styles.link}>
					<ExternalLink size={14} aria-hidden />
					<span>{element.link.replace(/^(https?:\/\/|mailto:)/i, '')}</span>
				</a>
			)}
		</aside>
	);
}
