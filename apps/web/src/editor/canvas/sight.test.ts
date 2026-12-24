import { type Page, patchNodes, routePage } from '@chart/diagram';
import { describe, expect, it } from 'vitest';
import { lostFromSight, type Sight } from './sight.ts';
import { box, line, pageOf } from './testPages.ts';

const page = pageOf(
	[box('a', 0, 0), box('b', 200, 0), box('far', 3000, 0)],
	[line('ab', 'a', 'b')],
);

function sightOf(shown: Page): Sight {
	return {
		page: shown,
		routes: routePage(shown),
		visible: { x: -50, y: -50, width: 800, height: 600 },
	};
}

function lost(before: Page, after: Page): string[] {
	return lostFromSight(before, sightOf(before), sightOf(after));
}

describe('lostFromSight', () => {
	it('follows a shape that goes back to where it cannot be seen', () => {
		expect(lost(patchNodes(page, ['far'], { x: 100 }), page)).toEqual(['far']);
	});

	it('keeps a whole chart in view when it no longer fits, as after undoing a tidy up', () => {
		const tidied = patchNodes(patchNodes(page, ['far'], { x: 400 }), ['a'], { y: 40 });
		expect(new Set(lost(tidied, page))).toEqual(new Set(['a', 'far', 'b', 'ab']));
	});

	it('follows to another page only when nothing there can be seen', () => {
		const moved = patchNodes(page, ['a', 'far'], { y: 100 });
		expect(lostFromSight(moved, null, sightOf(page))).toEqual([]);
		expect(lostFromSight(patchNodes(page, ['far'], { y: 9 }), null, sightOf(page))).toEqual([
			'far',
		]);
	});

	it('stays put when what changed can be seen, or could only partly be seen before', () => {
		expect(lost(patchNodes(page, ['a'], { x: 50 }), page)).toEqual([]);
		const moved = patchNodes(page, ['a', 'far'], { y: 100 });
		expect(lost(moved, page)).toEqual([]);
	});

	it('has nothing to show when an addition is undone', () => {
		const { far, ...others } = page.nodes;
		expect(lost(page, { ...page, nodes: others })).toEqual([]);
		expect(lost({ ...page, nodes: others }, page)).toEqual([far?.id]);
	});
});
