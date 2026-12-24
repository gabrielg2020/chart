import { ChevronDown, Maximize, Minus, Palette, Plus, Shapes } from 'lucide-react';
import type { ReactElement } from 'react';
import { Button, IconButton } from '../../components/Button.tsx';
import { MenuButton, type MenuItem } from '../../components/Menu.tsx';
import { type BoundCommand, useCanvasCommands, useCommand } from '../canvas/index.ts';
import { useEditor, useViewport } from '../state/EditorContext.ts';
import styles from './BottomBar.module.css';
import { PageMenu } from './pages/PageMenu.tsx';
import { PageTabs } from './pages/PageTabs.tsx';
import { PanelStore, setSheet, useNarrow } from './panelStore.ts';
import { usePanelFocus } from './usePanelFocus.ts';

/** Pages on the left and zoom on the right. On a phone it also opens the two sheets. */
export function BottomBar(): ReactElement {
	const narrow = useNarrow();
	const readOnly = useEditor((state) => state.readOnly);
	const focus = usePanelFocus();
	if (!narrow) {
		return (
			<footer className={styles.bar} {...focus}>
				<PageTabs />
				<ZoomControls />
			</footer>
		);
	}
	return (
		<footer className={styles.bar} {...focus}>
			{!readOnly && (
				<IconButton icon={Shapes} label="Shapes" onClick={() => toggleSheet('shapes')} />
			)}
			<PageMenu />
			<ZoomMenu />
			{!readOnly && (
				<IconButton icon={Palette} label="Style" onClick={() => toggleSheet('inspector')} />
			)}
		</footer>
	);
}

function toggleSheet(sheet: 'shapes' | 'inspector'): void {
	setSheet(PanelStore.getState().sheet === sheet ? null : sheet);
}

function ZoomControls(): ReactElement {
	const zoomIn = useCommand('zoomIn');
	const zoomOut = useCommand('zoomOut');
	const fit = useCommand('fitToPage');
	return (
		<div className={styles.zoom}>
			<CommandButton command={zoomOut} icon={Minus} />
			<ZoomMenu />
			<CommandButton command={zoomIn} icon={Plus} />
			<CommandButton command={fit} icon={Maximize} />
		</div>
	);
}

function CommandButton({
	command,
	icon,
}: {
	command: BoundCommand;
	icon: typeof Plus;
}): ReactElement {
	return (
		<IconButton
			icon={icon}
			label={command.label}
			{...(command.shortcut ? { shortcut: command.shortcut } : {})}
			disabled={!command.enabled}
			onClick={command.run}
		/>
	);
}

const zoomChoices = [50, 75, 100, 150, 200];

function ZoomMenu(): ReactElement {
	const percent = useViewport((state) => Math.round(state.viewport.zoom * 100));
	const canvas = useCanvasCommands();
	const fitPage = useCommand('fitToPage');
	const fitSelection = useCommand('fitToSelection');
	const actualSize = useCommand('zoomToActualSize');
	const items: MenuItem[] = [
		...zoomChoices.map((choice) => ({
			label: `${choice}%`,
			checked: choice === percent,
			...(choice === 100 && actualSize.shortcut ? { shortcut: actualSize.shortcut } : {}),
			onSelect: () => canvas.zoomTo(choice / 100),
		})),
		'divider',
		...[fitPage, fitSelection].map(({ label, shortcut, enabled, run }) => ({
			label,
			disabled: !enabled,
			...(shortcut ? { shortcut } : {}),
			onSelect: run,
		})),
	];
	return (
		<MenuButton items={items} label="Zoom" align="end" opens="up">
			{(props) => (
				<Button
					variant="quiet"
					className={styles.percent}
					aria-label={`Zoom, ${percent}%`}
					{...props}
				>
					{percent}%
					<ChevronDown size={13} aria-hidden />
				</Button>
			)}
		</MenuButton>
	);
}
