import { useEffect } from 'react';
import { useCanvasController } from '../../canvas/CanvasContext.ts';

/**
 * Put before a dialog, so it notes what had the focus before the dialog takes it. Gives the focus
 * back when both go away, or to the canvas if what had it is gone.
 */
export function ReturnFocus({ toCanvas = false }: { toCanvas?: boolean }): null {
	const canvas = useCanvasController();
	useEffect(() => {
		const opener = document.activeElement;
		return () => {
			if (document.activeElement !== document.body) return;
			if (!toCanvas && opener instanceof HTMLElement && opener !== document.body) opener.focus();
			if (document.activeElement === document.body) canvas.focus();
		};
	}, [canvas, toCanvas]);
	return null;
}
