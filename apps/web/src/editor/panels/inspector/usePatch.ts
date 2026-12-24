import { type EdgePatch, type NodePatch, patchEdges, patchNodes } from '@chart/diagram';
import { useCallback } from 'react';
import { useEditorActions } from '../../state/EditorContext.ts';
import type { SelectedElements } from './useSelection.ts';

export interface Patch {
	/** `field` names what is being changed, so dragging a slider undoes in one go. */
	nodes: (field: string, patch: NodePatch) => void;
	edges: (field: string, patch: EdgePatch) => void;
	/** Changes shapes and lines alike, for what they have in common. */
	style: (field: string, style: NonNullable<EdgePatch['style']>) => void;
}

/** Changes everything selected. Locked things are left as they are. */
export function usePatch({ ids, key }: SelectedElements): Patch {
	const actions = useEditorActions();
	const nodes = useCallback(
		(field: string, patch: NodePatch): void =>
			actions.change((page) => patchNodes(page, ids, patch), { mergeKey: `${field} ${key}` }),
		[actions, ids, key],
	);
	const edges = useCallback(
		(field: string, patch: EdgePatch): void =>
			actions.change((page) => patchEdges(page, ids, patch), { mergeKey: `${field} ${key}` }),
		[actions, ids, key],
	);
	const style = useCallback(
		(field: string, change: NonNullable<EdgePatch['style']>): void =>
			actions.change(
				(page) => patchEdges(patchNodes(page, ids, { style: change }), ids, { style: change }),
				{ mergeKey: `${field} ${key}` },
			),
		[actions, ids, key],
	);
	return { nodes, edges, style };
}
