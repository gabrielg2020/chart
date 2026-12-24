import {
	ArrowLeft,
	ChevronDown,
	Download,
	Ellipsis,
	FolderInput,
	Hand,
	History,
	Keyboard,
	LayoutGrid,
	MousePointer2,
	Redo2,
	Search,
	Share2,
	Spline,
	Undo2,
	WandSparkles,
} from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { Link } from 'react-router';
import { Button, IconButton } from '../../components/Button.tsx';
import { classNames } from '../../components/classNames.ts';
import { Menu, MenuButton, type MenuItem } from '../../components/Menu.tsx';
import { PopoverButton } from '../../components/Popover.tsx';
import { type BoundCommand, useCommand } from '../canvas/index.ts';
import { useEditor } from '../state/EditorContext.ts';
import { Overlays } from './dialogs/Overlays.tsx';
import { openOverlay, useNarrow } from './panelStore.ts';
import { FolderButton } from './topBar/FolderButton.tsx';
import { SaveStatus } from './topBar/SaveStatus.tsx';
import { TidyUp } from './topBar/TidyUp.tsx';
import { TitleBox } from './topBar/TitleBox.tsx';
import styles from './topBar/topBar.module.css';
import { useArrangeItems, useThemeMenu } from './topBar/useMenus.ts';
import { usePanelFocus } from './usePanelFocus.ts';

export interface TopBarProps {
	/** Set on the public view of a shared chart, where exports go through the link. */
	sharedToken?: string;
}

export function TopBar({ sharedToken }: TopBarProps): ReactElement {
	const narrow = useNarrow();
	const inBin = useEditor((state) => state.deletedElsewhere);
	const isShared = sharedToken !== undefined;
	const focus = usePanelFocus();
	return (
		<header className={styles.bar} {...focus}>
			{isShared ? <SharedBar /> : inBin ? <BinnedBar /> : narrow ? <NarrowBar /> : <WideBar />}
			<Overlays {...(isShared ? { sharedToken } : {})} />
		</header>
	);
}

/** What someone who was sent a link sees. */
function SharedBar(): ReactElement {
	return (
		<>
			<div className={classNames(styles.group, styles.start, styles.shared)}>
				<TitleBox />
			</div>
			<div className={classNames(styles.group, styles.end)}>
				<ThemeButton />
				<ExportButton />
			</div>
		</>
	);
}

/** The chart went to the bin while it was open. It can still be looked at and exported. */
function BinnedBar(): ReactElement {
	return (
		<>
			<div className={classNames(styles.group, styles.start)}>
				<BackLink />
				<TitleBox />
				<SaveStatus />
			</div>
			<div className={classNames(styles.group, styles.end)}>
				<ThemeButton />
				<ExportButton />
			</div>
		</>
	);
}

function WideBar(): ReactElement {
	const arrange = useArrangeItems();
	return (
		<>
			<div className={classNames(styles.group, styles.start)}>
				<BackLink />
				<FolderButton />
				<TitleBox />
				<SaveStatus />
			</div>
			<div className={styles.group}>
				<ToolButton command={useCommand('selectTool')} icon={MousePointer2} />
				<ToolButton command={useCommand('panTool')} icon={Hand} />
				<ToolButton command={useCommand('lineTool')} icon={Spline} />
				<span className={styles.divider} />
				<ToolButton command={useCommand('undo')} icon={Undo2} />
				<ToolButton command={useCommand('redo')} icon={Redo2} />
				<span className={styles.divider} />
				<MenuButton items={arrange} label="Arrange">
					{(props) => (
						<Button
							variant="quiet"
							icon={LayoutGrid}
							className={styles.labelled}
							aria-label="Arrange"
							title="Arrange"
							{...props}
						>
							<span>Arrange</span>
							<ChevronDown size={13} aria-hidden />
						</Button>
					)}
				</MenuButton>
				<PopoverButton label="Tidy up" content={(close) => <TidyUp onDone={close} />}>
					{(props) => (
						<Button
							variant="quiet"
							icon={WandSparkles}
							className={styles.labelled}
							aria-label="Tidy up"
							title="Tidy up"
							{...props}
						>
							<span>Tidy up</span>
						</Button>
					)}
				</PopoverButton>
			</div>
			<div className={classNames(styles.group, styles.end)}>
				<IconButton
					icon={Search}
					label="Find"
					shortcut="Ctrl+F"
					onClick={() => openOverlay('find')}
				/>
				<IconButton
					icon={History}
					label="Version history"
					onClick={() => openOverlay('versions')}
				/>
				<ThemeButton />
				<IconButton
					icon={Keyboard}
					label="Keyboard shortcuts"
					shortcut="?"
					onClick={() => openOverlay('shortcuts')}
				/>
				<span className={styles.divider} />
				<ExportButton />
				<Button
					icon={Share2}
					className={styles.labelled}
					aria-label="Share"
					title="Share"
					onClick={() => openOverlay('share')}
				>
					<span>Share</span>
				</Button>
			</div>
		</>
	);
}

function NarrowBar(): ReactElement {
	return (
		<>
			<div className={classNames(styles.group, styles.start)}>
				<BackLink />
				<TitleBox />
				<SaveStatus />
			</div>
			<div className={classNames(styles.group, styles.end)}>
				<ToolButton command={useCommand('undo')} icon={Undo2} />
				<ToolButton command={useCommand('redo')} icon={Redo2} />
				<MoreButton />
			</div>
		</>
	);
}

/** Everything that has no room of its own on a phone. */
function MoreButton(): ReactElement {
	const [at, setAt] = useState<{ x: number; y: number } | null>(null);
	const [arranging, setArranging] = useState<{ x: number; y: number } | null>(null);
	const select = useCommand('selectTool');
	const pan = useCommand('panTool');
	const line = useCommand('lineTool');
	const arrange = useArrangeItems();
	const theme = useThemeMenu();
	const hasSelection = useEditor((state) => state.selection.size > 0);

	const tool = (command: BoundCommand, icon: typeof Hand): MenuItem => {
		const { label, checked = false, run } = command;
		return { label, icon, checked, onSelect: run };
	};
	const items: MenuItem[] = [
		tool(select, MousePointer2),
		tool(pan, Hand),
		tool(line, Spline),
		'divider',
		{
			label: 'Arrange',
			icon: LayoutGrid,
			disabled: !hasSelection,
			onSelect: () => setArranging(at),
		},
		{ label: 'Tidy up', icon: WandSparkles, onSelect: () => openOverlay('tidy') },
		{ label: 'Find', icon: Search, onSelect: () => openOverlay('find') },
		'divider',
		{ label: 'Share', icon: Share2, onSelect: () => openOverlay('share') },
		{ label: 'Export', icon: Download, onSelect: () => openOverlay('export') },
		{ label: 'Version history', icon: History, onSelect: () => openOverlay('versions') },
		{ label: 'Move to a folder', icon: FolderInput, onSelect: () => openOverlay('folder') },
		'divider',
		...theme.items,
	];
	return (
		<>
			<IconButton
				icon={Ellipsis}
				label="More"
				aria-haspopup="menu"
				aria-expanded={at !== null}
				onClick={({ currentTarget }) => {
					const { right, bottom } = currentTarget.getBoundingClientRect();
					setAt({ x: right, y: bottom + 4 });
				}}
			/>
			{at && <Menu at={at} align="end" items={items} label="More" onClose={() => setAt(null)} />}
			{arranging && (
				<Menu
					at={arranging}
					align="end"
					items={arrange}
					label="Arrange"
					onClose={() => setArranging(null)}
				/>
			)}
		</>
	);
}

function BackLink(): ReactElement {
	return (
		<Link to="/" className={styles.back} aria-label="All charts" title="All charts">
			<ArrowLeft size={18} strokeWidth={1.8} aria-hidden />
		</Link>
	);
}

function ToolButton({ command, icon }: { command: BoundCommand; icon: typeof Hand }): ReactElement {
	const { label, shortcut, enabled, checked, run } = command;
	return (
		<IconButton
			icon={icon}
			label={label}
			{...(shortcut ? { shortcut } : {})}
			{...(checked === undefined ? {} : { pressed: checked })}
			disabled={!enabled}
			onClick={run}
		/>
	);
}

function ThemeButton(): ReactElement {
	const { icon, items } = useThemeMenu();
	return (
		<MenuButton items={items} label="Theme" align="end">
			{(props) => <IconButton icon={icon} label="Theme" {...props} />}
		</MenuButton>
	);
}

function ExportButton(): ReactElement {
	return (
		<Button
			variant="quiet"
			icon={Download}
			className={styles.labelled}
			aria-label="Export"
			title="Export"
			onClick={() => openOverlay('export')}
		>
			<span>Export</span>
		</Button>
	);
}
