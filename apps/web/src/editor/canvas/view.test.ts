import { describe, expect, it } from 'vitest';
import { clampZoom, toChartPoint } from '../state/viewport.ts';
import { type Pinch, pinchView } from './gestures/view.ts';
import { gridSpacing } from './grid.ts';
import { reachAt } from './settings.ts';
import { broughtIntoView, drawnAreaFor, fitMargin, scrollToShow, visibleRect } from './view.ts';

const canvas = { width: 1000, height: 600 };

describe('drawnAreaFor', () => {
	const view = { x: 0, y: 0, width: 1000, height: 600 };

	it('stays the same while panning within it, so nothing is drawn again', () => {
		const area = drawnAreaFor(view, null);
		expect(drawnAreaFor({ ...view, x: 300 }, area)).toBe(area);
		expect(drawnAreaFor({ ...view, x: 3000 }, area)).not.toBe(area);
	});

	it('shrinks after zooming in a long way', () => {
		const area = drawnAreaFor(view, null);
		const close = { x: 400, y: 200, width: 100, height: 60 };
		expect(drawnAreaFor(close, area).width).toBe(250);
	});
});

it('scrolls only as far as it must', () => {
	const viewport = { x: 0, y: 0, zoom: 1 };
	const onScreen = { x: 100, y: 100, width: 50, height: 50 };
	expect(scrollToShow(viewport, canvas, onScreen)).toBeNull();
	const next = scrollToShow(viewport, canvas, { ...onScreen, x: 1100 });
	expect(next).toMatchObject({ y: 0 });
	const { x, width } = visibleRect(next ?? viewport, canvas);
	expect(x + width).toBeGreaterThanOrEqual(1150);
	expect(x).toBeLessThan(250);
});

describe('broughtIntoView', () => {
	const viewport = { x: 0, y: 0, zoom: 1 };

	it('keeps the zoom while everything fits', () => {
		const rect = { x: 1200, y: 100, width: 300, height: 200 };
		expect(broughtIntoView(viewport, canvas, rect).zoom).toBe(1);
	});

	it('zooms out for more than fits, and leaves a phone most of its width', () => {
		const rect = { x: 0, y: 0, width: 2000, height: 1000 };
		const phone = { width: 390, height: 700 };
		expect(broughtIntoView(viewport, canvas, rect).zoom).toBeLessThan(0.5);
		const { zoom } = broughtIntoView(viewport, phone, rect);
		expect((rect.width * zoom) / phone.width).toBeGreaterThan(0.85);
		expect(fitMargin(canvas)).toBeGreaterThan(fitMargin(phone));
	});
});

it('reaches less far with a finger as the chart gets smaller, but never less than a mouse', () => {
	const onScreen = (zoom: number): number => reachAt('line', true, zoom) * zoom;
	expect(onScreen(1)).toBe(14);
	expect(onScreen(0.3)).toBeLessThan(10);
	expect(onScreen(0.16)).toBeCloseTo(reachAt('line', false, 0.16) * 0.16);
});

describe('pinchView', () => {
	const from = { x: 40, y: 20, zoom: 0.8 };
	const start: Pinch['fingers'] = [
		{ x: 200, y: 200 },
		{ x: 400, y: 200 },
	];

	it('keeps the chart under both fingers', () => {
		const now: Pinch['fingers'] = [
			{ x: 150, y: 260 },
			{ x: 550, y: 260 },
		];
		const next = pinchView(from, start, now, clampZoom);
		expect(next.zoom).toBeCloseTo(1.6);
		for (const finger of [0, 1] as const) {
			const before = toChartPoint(from, start[finger]);
			const after = toChartPoint(next, now[finger]);
			expect(after.x).toBeCloseTo(before.x);
			expect(after.y).toBeCloseTo(before.y);
		}
	});

	it('stops zooming at the limit but still follows the fingers', () => {
		const now: Pinch['fingers'] = [
			{ x: 0, y: 200 },
			{ x: 4000, y: 200 },
		];
		const next = pinchView(from, start, now, clampZoom);
		expect(next.zoom).toBe(4);
		const middle = toChartPoint(from, { x: 300, y: 200 });
		expect(toChartPoint(next, { x: 2000, y: 200 }).x).toBeCloseTo(middle.x);
	});
});

it('keeps dots apart at any zoom', () => {
	for (const zoom of [0.1, 0.25, 0.5, 1, 2, 4]) {
		expect(gridSpacing(zoom) * zoom).toBeGreaterThanOrEqual(14);
	}
});
