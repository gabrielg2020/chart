import { type Page, paintOrder, type RouteMap, routePage } from '@chart/diagram';

export type PaintOrder = ReturnType<typeof paintOrder>;

const ordersByPage = new WeakMap<Page, PaintOrder>();

export function paintOrderOf(page: Page): PaintOrder {
	let order = ordersByPage.get(page);
	if (!order) {
		order = paintOrder(page);
		ordersByPage.set(page, order);
	}
	return order;
}

/** Routes for the page on screen, worked out once a change and reusing every line that stayed put. */
export class RouteCache {
	#last: { page: Page; routes: RouteMap } | null = null;

	for(page: Page): RouteMap {
		if (this.#last?.page === page) return this.#last.routes;
		const previous = this.#last?.page.id === page.id ? this.#last : undefined;
		const routes = routePage(page, previous);
		this.#last = { page, routes };
		return routes;
	}
}
