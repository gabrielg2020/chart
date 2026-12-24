import { ChevronDown, Plus } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { Button } from '../../../components/Button.tsx';
import { MenuButton, type MenuItem } from '../../../components/Menu.tsx';
import { currentPage, useEditor, useEditorActions } from '../../state/EditorContext.ts';
import { canAddPage } from '../logic/pageChanges.ts';
import { RenameBox } from './PageTabs.tsx';
import { pageMenuItems } from './pageMenuItems.ts';
import styles from './pages.module.css';
import { useAgentPages } from './useAgentPages.ts';
import { usePageActions } from './usePageActions.ts';

/** All the pages behind one button, for a phone. */
export function PageMenu(): ReactElement {
	const document = useEditor((state) => state.document);
	const page = useEditor(currentPage);
	const readOnly = useEditor((state) => state.readOnly);
	const { setPage } = useEditorActions();
	const actions = usePageActions();
	const agentPages = useAgentPages();
	const [renaming, setRenaming] = useState(false);

	const pages: MenuItem[] = document.pages.map((other) => ({
		label: agentPages.has(other.id) ? `${other.name} (changed)` : other.name,
		checked: other.id === page.id,
		onSelect: () => setPage(other.id),
	}));
	const changes: MenuItem[] = readOnly
		? []
		: [
				'divider',
				{
					label: 'Add a page',
					icon: Plus,
					disabled: !canAddPage(document),
					onSelect: actions.add,
				},
				...pageMenuItems(document, page.id, actions, () => setRenaming(true)),
			];

	if (renaming) {
		return (
			<div className={styles.menuButton}>
				<RenameBox
					page={page}
					onRename={(name) => actions.rename(page.id, name)}
					onDone={() => setRenaming(false)}
				/>
			</div>
		);
	}
	return (
		<MenuButton items={[...pages, ...changes]} label="Pages" opens="up">
			{(props) => (
				<Button variant="quiet" className={styles.menuButton} {...props}>
					<span>{page.name}</span>
					{agentPages.size > 0 && (
						<span className={styles.dot}>
							<span className="visually-hidden">Another page was changed by an agent</span>
						</span>
					)}
					<ChevronDown size={14} aria-hidden />
				</Button>
			)}
		</MenuButton>
	);
}
