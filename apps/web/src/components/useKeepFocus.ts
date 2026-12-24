import { type RefObject, useEffect } from 'react';

const controls = 'a[href], button, input, select, textarea';
/** These look after focus themselves, and give it back when they close. */
const layers = 'dialog, [role="dialog"], [role="menu"]';

/**
 * Focus goes to the top of the page when what has it is taken away, such as a chart moved to the
 * bin. This moves it to the same control on the item next to it, or else to the nearest heading.
 */
export function useKeepFocus(page: RefObject<HTMLElement | null>): void {
	useEffect(() => {
		const container = page.current;
		if (!container) return;
		let last: Element | null = null;
		let removal: MutationRecord | null = null;

		const remember = ({ target }: Event): void => {
			if (!(target instanceof Element) || target.closest(layers)) return;
			last = container.contains(target) ? target.closest(controls) : null;
			removal = null;
		};
		const observer = new MutationObserver((records) => {
			if (!last || last.isConnected || !container.isConnected) return;
			removal = records.findLast(({ removedNodes }) => holding(removedNodes, last)) ?? removal;
			const isFree = document.activeElement === document.body;
			if (!removal || !isFree || document.querySelector('dialog[open]')) return;
			for (const place of placesNear(removal, last, container)) {
				if (/^H\d$/.test(place.tagName)) place.tabIndex = -1;
				place.focus();
				if (document.activeElement === place) return;
			}
		});

		observer.observe(document.body, { childList: true, subtree: true });
		document.addEventListener('focusin', remember);
		document.addEventListener('pointerdown', remember, true);
		return () => {
			observer.disconnect();
			document.removeEventListener('focusin', remember);
			document.removeEventListener('pointerdown', remember, true);
		};
	}, [page]);
}

function holding(nodes: NodeList, element: Element | null): Node | undefined {
	return [...nodes].find((node) => node.contains(element));
}

function placesNear(
	{ removedNodes, nextSibling, previousSibling, target }: MutationRecord,
	last: Element,
	container: Element,
): HTMLElement[] {
	const places: (HTMLElement | null | undefined)[] = [];
	const removed = holding(removedNodes, last);
	if (removed instanceof HTMLLIElement) {
		const position = [...removed.querySelectorAll(controls)].indexOf(last);
		for (const item of [nextSibling, previousSibling]) {
			if (item instanceof HTMLLIElement && item.isConnected)
				places.push(item.querySelectorAll<HTMLElement>(controls)[position]);
		}
	}
	for (let element: Node | null = target; element; element = element.parentNode) {
		if (element instanceof Element) places.push(element.querySelector<HTMLElement>('h1, h2, h3'));
		if (element === container) break;
	}
	return places.filter((place) => place instanceof HTMLElement);
}
