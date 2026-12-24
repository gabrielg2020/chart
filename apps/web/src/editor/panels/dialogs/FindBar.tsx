import type { ChartDocument } from '@chart/diagram';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { IconButton } from '../../../components/Button.tsx';
import { useCanvasCommands } from '../../canvas/index.ts';
import { useEditor, useEditorStores } from '../../state/EditorContext.ts';
import { type FoundElement, findElements } from '../logic/findElements.ts';
import { closeOverlay, useNarrow, usePanels } from '../panelStore.ts';
import styles from './dialogs.module.css';

const places: Record<FoundElement['foundIn'], string> = {
	text: '',
	notes: 'Notes: ',
	property: '',
	link: 'Link: ',
};

function describeMatch(document: ChartDocument, found: FoundElement): string {
	const page = document.pages.find((other) => other.id === found.pageId);
	const where = document.pages.length > 1 && page ? `${page.name} · ` : '';
	return `${where}${places[found.foundIn]}${found.excerpt}`;
}

/** Searches the whole chart and steps through what it finds, bringing each into view. */
export function FindBar(): ReactElement {
	const { editor } = useEditorStores();
	const canvas = useCanvasCommands();
	const document = useEditor((state) => state.document);
	const readOnly = useEditor((state) => state.readOnly);
	const narrow = useNarrow();
	const inspectorCollapsed = usePanels((state) => state.inspectorCollapsed);
	const input = useRef<HTMLInputElement>(null);
	// Kept from when it opened, or stepping to another page would reorder the list.
	const [startPageId] = useState(() => editor.getState().pageId);
	const [query, setQuery] = useState('');
	const [index, setIndex] = useState(0);

	const results = useMemo(
		() => findElements(document, query, startPageId),
		[document, query, startPageId],
	);
	const position = Math.min(index, Math.max(0, results.length - 1));
	const current = results[position];

	useEffect(() => input.current?.focus(), []);

	const reveal = (found: FoundElement | undefined): void => {
		if (found) canvas.revealNode(found.id);
	};
	const search = (typed: string): void => {
		setQuery(typed);
		setIndex(0);
		reveal(findElements(editor.getState().document, typed, startPageId)[0]);
	};
	const step = (by: 1 | -1): void => {
		if (results.length === 0) return;
		const next = (position + by + results.length) % results.length;
		setIndex(next);
		reveal(results[next]);
	};

	const panelWidth = readOnly ? 0 : inspectorCollapsed ? 44 : 248;
	return (
		<search
			className={styles.find}
			style={narrow ? undefined : { right: panelWidth + 12 }}
			aria-label="Find in this chart"
		>
			<div className={styles.findRow}>
				<input
					ref={input}
					type="text"
					aria-label="Find in this chart"
					placeholder="Find in this chart"
					autoComplete="off"
					spellCheck={false}
					value={query}
					onChange={(event) => search(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Escape') {
							event.stopPropagation();
							closeOverlay();
						}
						if (event.key === 'Enter') step(event.shiftKey ? -1 : 1);
					}}
				/>
				<span className={styles.findCount} role="status">
					{query.trim() !== '' &&
						(current ? `${position + 1} of ${results.length}` : 'Nothing found')}
				</span>
				<IconButton
					icon={ChevronUp}
					label="Previous"
					shortcut="Shift+Enter"
					disabled={results.length === 0}
					onClick={() => step(-1)}
				/>
				<IconButton
					icon={ChevronDown}
					label="Next"
					shortcut="Enter"
					disabled={results.length === 0}
					onClick={() => step(1)}
				/>
				<IconButton icon={X} label="Close find" onClick={closeOverlay} />
			</div>
			{current && <p className={styles.findMatch}>{describeMatch(document, current)}</p>}
		</search>
	);
}
