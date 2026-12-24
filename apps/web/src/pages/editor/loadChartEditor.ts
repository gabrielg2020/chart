import type { ComponentType } from 'react';
import type { ChartEditorProps } from '../../editor/ChartEditor.tsx';

/** The editor is most of the app, so it arrives separately from the other pages. */
export async function loadChartEditor(): Promise<{ default: ComponentType<ChartEditorProps> }> {
	const { ChartEditor } = await import('../../editor/ChartEditor.tsx');
	return { default: ChartEditor };
}

/** Fetches it ahead of need. A failure shows up when the editor is really drawn. */
export function preloadChartEditor(): void {
	loadChartEditor().catch(() => {});
}
