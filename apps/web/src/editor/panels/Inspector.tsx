import { PanelRightClose, PanelRightOpen, X } from 'lucide-react';
import type { ReactElement } from 'react';
import { IconButton } from '../../components/Button.tsx';
import { classNames } from '../../components/classNames.ts';
import { useEditor } from '../state/EditorContext.ts';
import { ArrangeSection } from './inspector/ArrangeSection.tsx';
import { ChartSummary } from './inspector/ChartSummary.tsx';
import { DetailsSection } from './inspector/DetailsSection.tsx';
import styles from './inspector/inspector.module.css';
import { LineSection } from './inspector/LineSection.tsx';
import { PositionSection } from './inspector/PositionSection.tsx';
import { SelectionHeader } from './inspector/SelectionHeader.tsx';
import { StyleSection } from './inspector/StyleSection.tsx';
import { type SelectedElements, useSelectedElements } from './inspector/useSelection.ts';
import { setPreferences, setSheet, useNarrow, usePanels } from './panelStore.ts';
import panel from './panels.module.css';
import { usePanelFocus } from './usePanelFocus.ts';

/** Everything that can be set about what is selected. */
export function Inspector(): ReactElement | null {
	const readOnly = useEditor((state) => state.readOnly);
	const collapsed = usePanels((state) => state.inspectorCollapsed);
	const sheetOpen = usePanels((state) => state.sheet === 'inspector');
	const narrow = useNarrow();
	const focus = usePanelFocus();
	if (readOnly) return null;
	if (collapsed && !narrow) {
		return (
			<aside className={classNames(panel.rail, panel.right)} aria-label="Style" {...focus}>
				<IconButton
					icon={PanelRightOpen}
					label="Show style"
					onClick={() => setPreferences({ inspectorCollapsed: false })}
				/>
			</aside>
		);
	}
	return (
		<aside
			className={classNames(panel.side, panel.right)}
			aria-label="Style"
			data-open={sheetOpen}
			inert={narrow && !sheetOpen}
			{...focus}
		>
			<div className={styles.close}>
				{narrow ? (
					<IconButton icon={X} label="Close style" onClick={() => setSheet(null)} />
				) : (
					<IconButton
						icon={PanelRightClose}
						label="Hide style"
						onClick={() => setPreferences({ inspectorCollapsed: true })}
					/>
				)}
			</div>
			{(!narrow || sheetOpen) && <InspectorBody />}
		</aside>
	);
}

function InspectorBody(): ReactElement {
	const selected = useSelectedElements();
	if (selected.nodes.length + selected.edges.length === 0) {
		return (
			<div className={styles.body}>
				<ChartSummary />
			</div>
		);
	}
	// A new selection gets new boxes, so nothing half typed can land on the wrong shape.
	return (
		<div key={selected.key} className={styles.body}>
			<SelectionHeader selected={selected} />
			<Controls selected={selected} />
		</div>
	);
}

function Controls({ selected }: { selected: SelectedElements }): ReactElement | null {
	const { nodes, edges } = selected;
	if ([...nodes, ...edges].every((element) => element.locked)) return null;
	return (
		<>
			{nodes.length > 1 && <ArrangeSection />}
			{edges.length > 0 && nodes.length === 0 && <LineSection selected={selected} />}
			<StyleSection selected={selected} />
			{nodes.length > 0 && <PositionSection selected={selected} />}
			<DetailsSection selected={selected} />
		</>
	);
}
