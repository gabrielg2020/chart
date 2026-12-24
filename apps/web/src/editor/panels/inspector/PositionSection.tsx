import { moveElements, type Rect, resizeNodes, unionRects } from '@chart/diagram';
import type { ReactElement } from 'react';
import { useEditorActions } from '../../state/EditorContext.ts';
import { NumberField } from '../controls/NumberField.tsx';
import { Section } from '../controls/Section.tsx';
import styles from './inspector.module.css';
import type { SelectedElements } from './useSelection.ts';

const furthest = 1_000_000;
const largest = 100_000;
const smallest = 8;

/** Where the selected shapes are and how big, as one box around them all. */
export function PositionSection({ selected }: { selected: SelectedElements }): ReactElement | null {
	const actions = useEditorActions();
	const { ids, nodes, key } = selected;
	const box = unionRects(nodes.filter((node) => !node.locked));
	if (!box) return null;

	const move = (field: 'x' | 'y', to: number | undefined): void => {
		if (to === undefined) return;
		const delta = { x: 0, y: 0, [field]: to - box[field] };
		actions.change((page) => moveElements(page, ids, delta), { mergeKey: `${field} ${key}` });
	};
	const resize = (field: 'width' | 'height', to: number | undefined): void => {
		if (to === undefined) return;
		const target: Rect = { ...box, [field]: to };
		actions.change((page) => resizeNodes(page, ids, box, target), {
			mergeKey: `${field} ${key}`,
		});
	};
	const shared = (value: number) => ({ mixed: false, value }) as const;

	return (
		<Section title="Position and size">
			<div className={styles.pairs}>
				<NumberField
					label="Distance from the left"
					mark="X"
					value={shared(box.x)}
					min={-furthest}
					max={furthest}
					required
					onChange={(to) => move('x', to)}
				/>
				<NumberField
					label="Distance from the top"
					mark="Y"
					value={shared(box.y)}
					min={-furthest}
					max={furthest}
					required
					onChange={(to) => move('y', to)}
				/>
				<NumberField
					label="Width"
					mark="W"
					value={shared(box.width)}
					min={smallest}
					max={largest}
					required
					onChange={(to) => resize('width', to)}
				/>
				<NumberField
					label="Height"
					mark="H"
					value={shared(box.height)}
					min={smallest}
					max={largest}
					required
					onChange={(to) => resize('height', to)}
				/>
			</div>
		</Section>
	);
}
