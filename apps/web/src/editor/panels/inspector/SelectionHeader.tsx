import { getShape } from '@chart/catalogue';
import { type Id, type Page, type Point, setLocked, swapShape } from '@chart/diagram';
import { Lock, LockOpen, Replace } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { Button } from '../../../components/Button.tsx';
import { useTheme } from '../../../theme/theme.ts';
import { useCommand } from '../../canvas/index.ts';
import { useEditorActions } from '../../state/EditorContext.ts';
import { countOf } from '../logic/counts.ts';
import { noteShapeUsed } from '../logic/recentShapes.ts';
import { ProviderNames } from '../logic/shapeSections.ts';
import { ShapePicker } from '../ShapePicker.tsx';
import { ShapePreview } from '../shapes/ShapePreview.tsx';
import styles from './inspector.module.css';
import type { SelectedElements } from './useSelection.ts';

function describe({ nodes, edges }: SelectedElements): { title: string; detail?: string } {
	const [node] = nodes;
	if (node && nodes.length + edges.length === 1) {
		const shape = getShape(node.shape);
		return { title: shape.name, detail: `${ProviderNames[shape.provider]}, ${shape.category}` };
	}
	if (nodes.length === 0 && edges.length === 1) return { title: 'Line' };
	const counts = [
		nodes.length > 0 ? countOf(nodes.length, 'shape') : '',
		edges.length > 0 ? countOf(edges.length, 'line') : '',
	];
	return { title: counts.filter(Boolean).join(', ') };
}

function unlock(ids: ReadonlySet<Id>): (page: Page) => Page {
	return (page) => setLocked(page, ids, false);
}

export function SelectionHeader({ selected }: { selected: SelectedElements }): ReactElement {
	const { theme } = useTheme();
	const actions = useEditorActions();
	const lock = useCommand('lock');
	const [picking, setPicking] = useState<Point | null>(null);
	const { nodes, edges, ids } = selected;
	const { title, detail } = describe(selected);
	const [first] = nodes;
	const isSingleShape = first !== undefined && nodes.length + edges.length === 1;
	const elements = [...nodes, ...edges];
	const lockedCount = elements.filter((element) => element.locked).length;
	const allLocked = lockedCount === elements.length;

	return (
		<>
			<div className={styles.header}>
				{isSingleShape && <ShapePreview shape={getShape(first.shape)} theme={theme} size={28} />}
				<div className={styles.titles}>
					<h2>{title}</h2>
					{detail && <p>{detail}</p>}
				</div>
			</div>
			{!allLocked && (
				<div className={styles.headerButtons}>
					{nodes.length > 0 && (
						<Button
							icon={Replace}
							aria-haspopup="dialog"
							onClick={({ currentTarget }) => {
								const { right, bottom } = currentTarget.getBoundingClientRect();
								setPicking({ x: right, y: bottom });
							}}
						>
							Change shape
						</Button>
					)}
					{lockedCount === 0 && (
						<Button
							icon={Lock}
							title={lock.shortcut ? `Lock (${lock.shortcut})` : 'Lock'}
							onClick={lock.run}
						>
							Lock
						</Button>
					)}
				</div>
			)}
			{lockedCount > 0 && (
				<div className={styles.locked}>
					<Lock size={15} aria-hidden />
					<span>{allLocked ? 'Locked' : `${lockedCount} of ${elements.length} locked`}</span>
					<Button icon={LockOpen} onClick={() => actions.change(unlock(ids))}>
						Unlock
					</Button>
				</div>
			)}
			{picking && first && (
				<ShapePicker
					at={picking}
					from={first.shape}
					label="Change shape"
					onClose={() => setPicking(null)}
					onPick={(shapeId) => {
						setPicking(null);
						noteShapeUsed(shapeId);
						actions.change((page) => swapShape(page, ids, shapeId));
					}}
				/>
			)}
		</>
	);
}
