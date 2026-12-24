import { type KeyboardEvent, useCallback } from 'react';
import { useCanvasController } from '../canvas/CanvasContext.ts';

export interface PanelFocus {
	ref: (panel: HTMLElement | null) => (() => void) | undefined;
	onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

/**
 * Keeps the keyboard on the canvas rather than nowhere. Escape goes back to it from any control in a
 * panel, and so does the focus when the control that had it goes away, such as Unlock once pressed.
 */
export function usePanelFocus(): PanelFocus {
	const canvas = useCanvasController();

	const ref = useCallback(
		(panel: HTMLElement | null): (() => void) | undefined => {
			if (!panel) return;
			let focused: HTMLElement | null = null;
			// A popover may still be handing the focus back, so this waits until everything has settled.
			const rescue = (): void => {
				requestAnimationFrame(() => {
					const { activeElement, body } = document;
					// A closed panel can still hold the focus here, because the browser takes it away later.
					if (activeElement === body || activeElement?.closest('[inert]')) canvas.focus();
				});
			};
			const remember = ({ target }: FocusEvent): void => {
				focused = target as HTMLElement;
			};
			const observer = new MutationObserver(() => {
				if (!focused) return;
				if (panel.contains(focused) && !focused.matches('[inert] *, :disabled')) return;
				focused = null;
				rescue();
			});
			panel.addEventListener('focusin', remember);
			observer.observe(panel, {
				childList: true,
				subtree: true,
				attributes: true,
				attributeFilter: ['inert', 'disabled'],
			});
			return () => {
				if (panel.contains(document.activeElement)) rescue();
				panel.removeEventListener('focusin', remember);
				observer.disconnect();
			};
		},
		[canvas],
	);

	const onKeyDown = useCallback(
		(event: KeyboardEvent<HTMLElement>): void => {
			// Dialogs are drawn inside the top bar, and close themselves.
			const isInDialog = (event.target as Element).closest('dialog') !== null;
			if (event.key === 'Escape' && !isInDialog) canvas.focus();
		},
		[canvas],
	);

	return { ref, onKeyDown };
}
