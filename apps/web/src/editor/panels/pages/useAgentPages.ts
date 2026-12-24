import type { Id } from '@chart/diagram';
import { useEffect, useState } from 'react';
import { useEditor, useEditorStores } from '../../state/EditorContext.ts';
import { pagesChangedByAgent } from '../logic/agentPages.ts';

/** Pages an agent has changed since they were last open. */
export function useAgentPages(): ReadonlySet<Id> {
	const { editor } = useEditorStores();
	const pageId = useEditor((state) => state.pageId);
	const [changed, setChanged] = useState<ReadonlySet<Id>>(new Set());

	useEffect(
		() =>
			editor.subscribe((state, previous) => {
				const ids = pagesChangedByAgent(previous, state);
				if (ids.length > 0) setChanged((current) => new Set([...current, ...ids]));
			}),
		[editor],
	);

	useEffect(() => {
		setChanged((current) =>
			current.has(pageId) ? new Set([...current].filter((id) => id !== pageId)) : current,
		);
	}, [pageId]);

	return changed;
}
