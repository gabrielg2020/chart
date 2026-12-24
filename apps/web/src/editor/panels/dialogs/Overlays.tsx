import { Fragment, type ReactElement, useEffect } from 'react';
import { Dialog } from '../../../components/Dialog.tsx';
import { useEditor } from '../../state/EditorContext.ts';
import {
	closeOverlay,
	focusShapeSearch,
	type Overlay,
	openOverlay,
	usePanels,
} from '../panelStore.ts';
import { ShortcutsDialog } from '../ShortcutsDialog.tsx';
import { FolderDialog } from '../topBar/FolderButton.tsx';
import { TidyUp } from '../topBar/TidyUp.tsx';
import { ExportDialog } from './ExportDialog.tsx';
import { FindBar } from './FindBar.tsx';
import { ReturnFocus } from './ReturnFocus.tsx';
import { ShareDialog } from './ShareDialog.tsx';
import { VersionHistory } from './VersionHistory.tsx';

const takesText = 'input:not([type="range"]), textarea, select, [contenteditable="true"]';

/** Opens find with Ctrl+F, and the shape search with a slash while nothing is being typed. */
function usePanelShortcuts(): void {
	const readOnly = useEditor((state) => state.readOnly);
	useEffect(() => {
		const handleKey = (event: KeyboardEvent): void => {
			const target = event.target instanceof Element ? event.target : null;
			if (event.defaultPrevented || event.altKey || target?.closest('dialog')) return;
			const hasMod = event.ctrlKey || event.metaKey;
			if (hasMod && !event.shiftKey && event.key.toLowerCase() === 'f') {
				event.preventDefault();
				openOverlay('find');
			} else if (event.key === '/' && !hasMod && !readOnly && !target?.closest(takesText)) {
				event.preventDefault();
				focusShapeSearch();
			}
		};
		window.addEventListener('keydown', handleKey);
		return () => window.removeEventListener('keydown', handleKey);
	}, [readOnly]);
}

/** Whatever is open over the editor. */
export function Overlays({ sharedToken }: { sharedToken?: string }): ReactElement | null {
	const overlay = usePanels((state) => state.overlay);
	usePanelShortcuts();
	useEffect(() => closeOverlay, []);
	if (!overlay) return null;
	return (
		<Fragment key={overlay}>
			<ReturnFocus toCanvas={overlay === 'find'} />
			<OpenOverlay overlay={overlay} {...(sharedToken === undefined ? {} : { sharedToken })} />
		</Fragment>
	);
}

interface OpenOverlayProps {
	overlay: Overlay;
	sharedToken?: string;
}

function OpenOverlay({ overlay, sharedToken }: OpenOverlayProps): ReactElement {
	switch (overlay) {
		case 'find':
			return <FindBar />;
		case 'share':
			return <ShareDialog />;
		case 'export':
			return <ExportDialog {...(sharedToken === undefined ? {} : { sharedToken })} />;
		case 'versions':
			return <VersionHistory />;
		case 'shortcuts':
			return <ShortcutsDialog onClose={closeOverlay} />;
		case 'folder':
			return <FolderDialog />;
		case 'newFolder':
			return <FolderDialog isNew />;
		case 'tidy':
			return (
				<Dialog title="Tidy up" onClose={closeOverlay}>
					<TidyUp onDone={closeOverlay} />
				</Dialog>
			);
	}
}
