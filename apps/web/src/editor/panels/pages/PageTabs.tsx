import type { Id, Page } from '@chart/diagram';
import { ChevronDown, Plus } from 'lucide-react';
import {
	type KeyboardEvent,
	type PointerEvent,
	type ReactElement,
	useEffect,
	useRef,
	useState,
} from 'react';
import { IconButton } from '../../../components/Button.tsx';
import { Menu } from '../../../components/Menu.tsx';
import { useEditor, useEditorActions } from '../../state/EditorContext.ts';
import { useDraft } from '../controls/useDraft.ts';
import { canAddPage } from '../logic/pageChanges.ts';
import { pageMenuItems } from './pageMenuItems.ts';
import styles from './pages.module.css';
import { useAgentPages } from './useAgentPages.ts';
import { usePageActions } from './usePageActions.ts';
import { useTabDrag } from './useTabDrag.ts';

export function PageTabs(): ReactElement {
	const document = useEditor((state) => state.document);
	const pageId = useEditor((state) => state.pageId);
	const readOnly = useEditor((state) => state.readOnly);
	const { setPage } = useEditorActions();
	const actions = usePageActions();
	const agentPages = useAgentPages();
	const list = useRef<HTMLDivElement>(null);
	const drag = useTabDrag(list, actions.move);
	const [renaming, setRenaming] = useState<Id | null>(null);
	const [menu, setMenu] = useState<{ id: Id; at: { x: number; y: number } } | null>(null);
	const { pages } = document;

	useEffect(() => {
		list.current
			?.querySelector(`[data-page="${pageId}"]`)
			?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}, [pageId]);

	const handleKey = (event: KeyboardEvent): void => {
		const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (event.key === 'F2' && !readOnly) setRenaming(pageId);
		if (!step) return;
		event.preventDefault();
		event.stopPropagation();
		const index = pages.findIndex((page) => page.id === pageId);
		const next = pages[(index + step + pages.length) % pages.length];
		if (!next) return;
		setPage(next.id);
		list.current?.querySelector<HTMLElement>(`[data-page="${next.id}"] [role="tab"]`)?.focus();
	};

	return (
		<div className={styles.tabs}>
			<div ref={list} role="tablist" aria-label="Pages" className={styles.list}>
				{pages.map((page, index) => {
					const shift = drag.shiftOf(index);
					const isOpen = page.id === pageId;
					return (
						<div
							key={page.id}
							data-page={page.id}
							role="presentation"
							className={styles.tab}
							data-open={isOpen || undefined}
							data-dragged={page.id === drag.draggedId || undefined}
							style={shift === 0 ? undefined : { transform: `translateX(${shift}px)` }}
						>
							{renaming === page.id ? (
								<RenameBox
									page={page}
									onRename={(name) => actions.rename(page.id, name)}
									onDone={() => setRenaming(null)}
								/>
							) : (
								<PageTab
									page={page}
									isOpen={isOpen}
									changedByAgent={agentPages.has(page.id)}
									canEdit={!readOnly}
									onOpen={() => {
										if (!drag.wasDragged()) setPage(page.id);
									}}
									onPress={(event) => {
										if (!readOnly) drag.start(event, page.id);
									}}
									onRename={() => setRenaming(page.id)}
									onMenu={(at) => setMenu({ id: page.id, at })}
									onKey={handleKey}
								/>
							)}
						</div>
					);
				})}
			</div>
			{!readOnly && (
				<IconButton
					icon={Plus}
					label="Add a page"
					disabled={!canAddPage(document)}
					onClick={actions.add}
				/>
			)}
			{menu && (
				<Menu
					at={menu.at}
					opens="up"
					label="Page"
					items={pageMenuItems(document, menu.id, actions, () => setRenaming(menu.id))}
					onClose={() => setMenu(null)}
				/>
			)}
		</div>
	);
}

interface PageTabProps {
	page: Page;
	isOpen: boolean;
	changedByAgent: boolean;
	canEdit: boolean;
	onOpen: () => void;
	onPress: (event: PointerEvent<HTMLElement>) => void;
	onRename: () => void;
	onMenu: (at: { x: number; y: number }) => void;
	onKey: (event: KeyboardEvent) => void;
}

function PageTab({
	page,
	isOpen,
	changedByAgent,
	canEdit,
	onOpen,
	onPress,
	onRename,
	onMenu,
	onKey,
}: PageTabProps): ReactElement {
	return (
		<>
			<button
				type="button"
				role="tab"
				aria-selected={isOpen}
				tabIndex={isOpen ? 0 : -1}
				className={styles.name}
				title={page.name}
				onClick={onOpen}
				onPointerDown={onPress}
				onDoubleClick={canEdit ? onRename : undefined}
				onContextMenu={(event) => {
					event.preventDefault();
					if (canEdit) onMenu({ x: event.clientX, y: event.clientY });
				}}
				onKeyDown={onKey}
			>
				<span>{page.name}</span>
				{changedByAgent && (
					<span className={styles.dot}>
						<span className="visually-hidden">Changed by an agent</span>
					</span>
				)}
			</button>
			{isOpen && canEdit && (
				<button
					type="button"
					className={styles.more}
					aria-label={`Options for ${page.name}`}
					aria-haspopup="menu"
					onClick={({ currentTarget }) => {
						const { left, top } = currentTarget.getBoundingClientRect();
						onMenu({ x: left, y: top });
					}}
				>
					<ChevronDown size={13} aria-hidden />
				</button>
			)}
		</>
	);
}

interface RenameBoxProps {
	page: Page;
	onRename: (name: string) => void;
	onDone: () => void;
}

export function RenameBox({ page, onRename, onDone }: RenameBoxProps): ReactElement {
	const draft = useDraft(page.name, onRename);
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => input.current?.select(), []);
	return (
		<input
			ref={input}
			type="text"
			className={styles.rename}
			aria-label="Page name"
			maxLength={100}
			size={Math.max(6, draft.text.length)}
			value={draft.text}
			onChange={(event) => draft.type(event.target.value)}
			onBlur={() => {
				draft.commit();
				onDone();
			}}
			onKeyDown={(event) => {
				event.stopPropagation();
				if (event.key === 'Escape') draft.cancel();
				if (event.key === 'Enter' || event.key === 'Escape') onDone();
			}}
		/>
	);
}
