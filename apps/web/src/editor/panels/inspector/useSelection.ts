import type { ChartEdge, ChartNode, Id, Page } from '@chart/diagram';
import { useMemo } from 'react';
import { currentPage, useEditor } from '../../state/EditorContext.ts';

export interface SelectedElements {
	page: Page;
	ids: ReadonlySet<Id>;
	nodes: ChartNode[];
	edges: ChartEdge[];
	/** Changes with what is selected, and not with what it looks like. */
	key: string;
}

export function useSelectedElements(): SelectedElements {
	const page = useEditor(currentPage);
	const ids = useEditor((state) => state.selection);
	const key = useMemo(() => [...ids].join(' '), [ids]);
	return useMemo(
		() => ({
			page,
			ids,
			key,
			nodes: [...ids].flatMap((id) => page.nodes[id] ?? []),
			edges: [...ids].flatMap((id) => page.edges[id] ?? []),
		}),
		[page, ids, key],
	);
}
