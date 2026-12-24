import { runInNewContext } from 'node:vm';
import {
	nodeDrawnRect,
	nodeOuterRect,
	nodeScene,
	nodeSizeForText,
	nodeTextLayout,
	type Page,
	PageSchema,
	pageBounds,
	paintOrder,
	renderPageToSvg,
	routePage,
	type Theme,
	toMermaid,
} from '@chart/diagram';
import { expect, it } from 'vitest';
import { Random } from './Random.ts';
import { randomPage } from './randomPage.ts';
import { problemsBySeed } from './seeds.ts';

const usualRuns = 200;
const pageLimitInMs = 5_000;
const themes: Theme[] = ['light', 'dark'];

/** Runs work that may never end. The time limit of a test cannot stop a loop that never lets go. */
function inTime<Result>(work: () => Result): Result {
	return runInNewContext('work()', { work }, { timeout: pageLimitInMs }) as Result;
}

/** Numbers that are not real ones, which JSON would quietly turn into null. */
function hasBadNumber(value: unknown): boolean {
	if (typeof value === 'number') return !Number.isFinite(value);
	if (typeof value === 'string') return /\b(NaN|Infinity|undefined)\b/.test(value);
	if (value instanceof Map) return [...value.values()].some(hasBadNumber);
	return typeof value === 'object' && value !== null && Object.values(value).some(hasBadNumber);
}

/** Everything that is worked out to show or export a page. */
const drawings: Record<string, (page: Page) => unknown> = {
	'the lines': routePage,
	'the bounds': (page) => pageBounds(page),
	'the order': paintOrder,
	'the shapes': (page) =>
		Object.values(page.nodes).map((node) => [
			nodeTextLayout(node),
			nodeSizeForText(node),
			nodeOuterRect(node),
			nodeDrawnRect(node),
			themes.map((theme) => nodeScene(node, theme)),
		]),
	'the picture': (page) =>
		themes.map((theme) =>
			renderPageToSvg(page, { theme, background: 'solid', iconHref: (icon) => icon }),
		),
	Mermaid: toMermaid,
};

function problemsDrawing(page: Page): string[] {
	return Object.entries(drawings).flatMap(([name, draw]) => {
		try {
			return hasBadNumber(inTime(() => draw(page))) ? [`${name} has a number that is not one`] : [];
		} catch (error) {
			return [`${name}: ${error}`];
		}
	});
}

it('draws any page that the schema allows, in time and without a bad number', async () => {
	const check = (seed: number): string[] => {
		const page = randomPage(new Random(seed));
		const parsed = PageSchema.safeParse(page);
		return parsed.success ? problemsDrawing(page) : [`not a valid page: ${parsed.error.message}`];
	};
	expect(await problemsBySeed(usualRuns, check)).toEqual([]);
});
