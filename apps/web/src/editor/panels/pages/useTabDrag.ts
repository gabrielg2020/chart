import type { Id } from '@chart/diagram';
import { type PointerEvent, type RefObject, useRef, useState } from 'react';

interface Drag {
	id: Id;
	from: number;
	to: number;
	distance: number;
	width: number;
}

export interface TabDrag {
	start: (event: PointerEvent<HTMLElement>, id: Id) => void;
	/** How far to draw a tab from its place, in pixels. */
	shiftOf: (index: number) => number;
	draggedId: Id | null;
	/** True for the click that ends a drag, which should not also open the page. */
	wasDragged: () => boolean;
}

const threshold = 5;

/** Reorders tabs with the pointer, sliding the others out of the way. */
export function useTabDrag(
	list: RefObject<HTMLElement | null>,
	onMove: (id: Id, to: number) => void,
): TabDrag {
	const [drag, setDrag] = useState<Drag | null>(null);
	const justDragged = useRef(false);

	const start = (event: PointerEvent<HTMLElement>, id: Id): void => {
		justDragged.current = false;
		if (event.button !== 0 || event.pointerType === 'touch') return;
		const tabs = [...(list.current?.querySelectorAll<HTMLElement>('[data-page]') ?? [])];
		const from = tabs.findIndex((tab) => tab.dataset.page === id);
		const boxes = tabs.map((tab) => tab.getBoundingClientRect());
		const own = boxes[from];
		if (!own) return;
		const startedAt = event.clientX;
		let latest: Drag | null = null;

		const move = (moved: globalThis.PointerEvent): void => {
			const distance = moved.clientX - startedAt;
			if (!latest && Math.abs(distance) < threshold) return;
			const centre = own.left + own.width / 2 + distance;
			const to = boxes.filter(
				(box, index) => index !== from && box.left + box.width / 2 < centre,
			).length;
			latest = { id, from, to, distance, width: own.width };
			setDrag(latest);
		};
		const finish = (ended: globalThis.PointerEvent): void => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', finish);
			window.removeEventListener('pointercancel', finish);
			setDrag(null);
			if (!latest) return;
			justDragged.current = true;
			if (ended.type === 'pointerup' && latest.to !== latest.from) onMove(id, latest.to);
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', finish);
		window.addEventListener('pointercancel', finish);
	};

	const shiftOf = (index: number): number => {
		if (!drag) return 0;
		if (index === drag.from) return drag.distance;
		if (index > drag.from && index <= drag.to) return -drag.width;
		if (index < drag.from && index >= drag.to) return drag.width;
		return 0;
	};

	return {
		start,
		shiftOf,
		draggedId: drag?.id ?? null,
		wasDragged: () => justDragged.current,
	};
}
