import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { MissingEditorError } from '../state/EditorContext.ts';
import type { CanvasController } from './CanvasController.ts';
import type { CanvasUiState } from './canvasUi.ts';
import { type CanvasActions, type CommandId, Commands, runCommand } from './commands.ts';
import { copiedStyle } from './copiedStyle.ts';

export const CanvasContext = createContext<CanvasController | null>(null);

export function useCanvasController(): CanvasController {
	const controller = useContext(CanvasContext);
	if (!controller) throw new MissingEditorError();
	return controller;
}

export function useCanvasUi<Value>(selector: (state: CanvasUiState) => Value): Value {
	return useStore(useCanvasController().ui, selector);
}

/** Moves the view and adds shapes, from anywhere inside the editor. */
export function useCanvasCommands(): CanvasActions {
	return useCanvasController();
}

export interface BoundCommand {
	id: CommandId;
	label: string;
	shortcut: string | undefined;
	enabled: boolean;
	/** Undefined for a command that is not on or off. */
	checked: boolean | undefined;
	run: () => void;
}

/** One command from the shared list, kept up to date with the selection. */
export function useCommand(id: CommandId): BoundCommand {
	const controller = useCanvasController();
	const { context } = controller;
	const command = Commands[id];
	// Whether there is a style to paste is not part of the chart.
	useStore(copiedStyle);
	const enabled = useStore(context.editor, () => command.enabled(context));
	const checked = useStore(context.editor, () => command.checked?.(context));
	return {
		id,
		label: command.label,
		shortcut: command.shortcut,
		enabled,
		checked,
		run: () => {
			runCommand(id, context);
		},
	};
}
