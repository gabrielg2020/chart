import type { GeometryName } from '@chart/catalogue';
import type { Rect } from './rect.ts';
import { round } from './round.ts';

/** How a shape is drawn: one closed outline, and lines on top of it that are never filled. */
export interface Outline {
	outline: string;
	/** Closed shapes drawn first, such as the pages behind the front one. */
	behind: string[];
	details: string[];
}

type Corner = [x: number, y: number];

function path(parts: TemplateStringsArray, ...values: number[]): string {
	return parts.reduce((text, part, index) => text + round(values[index - 1] as number) + part);
}

function polygon(corners: Corner[]): string {
	return `M${corners.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}Z`;
}

export function rectanglePath(rect: Rect, radius = 0): string {
	const { x, y, width, height } = rect;
	const r = Math.min(radius, width / 2, height / 2);
	if (r <= 0) return path`M${x} ${y}H${x + width}V${y + height}H${x}Z`;
	const right = x + width;
	const bottom = y + height;
	return path`M${x + r} ${y}H${right - r}A${r} ${r} 0 0 1 ${right} ${y + r}V${bottom - r}A${r} ${r} 0 0 1 ${right - r} ${bottom}H${x + r}A${r} ${r} 0 0 1 ${x} ${bottom - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

/** A band along the top of a rounded rectangle. */
export function topRoundedPath(rect: Rect, radius: number): string {
	const { x, y, width, height } = rect;
	const r = Math.max(0, Math.min(radius, width / 2, height));
	const right = x + width;
	return path`M${x} ${y + height}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}H${right - r}A${r} ${r} 0 0 1 ${right} ${y + r}V${y + height}Z`;
}

/** A band down the left of a rounded rectangle. */
export function leftRoundedPath(rect: Rect, radius: number): string {
	const { x, y, width, height } = rect;
	const r = Math.max(0, Math.min(radius, width, height / 2));
	const right = x + width;
	const bottom = y + height;
	return path`M${right} ${y}H${x + r}A${r} ${r} 0 0 0 ${x} ${y + r}V${bottom - r}A${r} ${r} 0 0 0 ${x + r} ${bottom}H${right}Z`;
}

function ellipsePath(centreX: number, centreY: number, radiusX: number, radiusY: number): string {
	return path`M${centreX - radiusX} ${centreY}A${radiusX} ${radiusY} 0 0 1 ${centreX + radiusX} ${centreY}A${radiusX} ${radiusY} 0 0 1 ${centreX - radiusX} ${centreY}Z`;
}

/** How far the slanted or curved part of a shape reaches into its rectangle. */
export function outlineInset(geometry: GeometryName, rect: Rect): number {
	const { width, height } = rect;
	switch (geometry) {
		case 'parallelogram':
		case 'trapezoid':
		case 'hexagon':
			return Math.min(height * 0.3, width * 0.25);
		case 'cylinder':
			return Math.min(height * 0.13, width * 0.13, 28);
		case 'queue':
			return Math.min(height * 0.18, width * 0.12, 28);
		case 'document':
		case 'documents':
			return Math.min(height * 0.13, 18);
		case 'note':
			return Math.min(16, width * 0.25, height * 0.25);
		case 'callout':
			return Math.min(18, height * 0.25);
		case 'predefined-process':
			return Math.min(12, width * 0.12);
		case 'internal-storage':
			return Math.min(14, width * 0.15, height * 0.2);
		case 'manual-input':
			return Math.min(18, height * 0.28);
		case 'delay':
			return Math.min(height / 2, width / 2);
		default:
			return 0;
	}
}

function documentPath(rect: Rect, wave: number): string {
	const { x, y, width } = rect;
	const base = y + rect.height - wave;
	return path`M${x} ${y}H${x + width}V${base}C${x + width * 0.78} ${base - wave * 1.1} ${x + width * 0.62} ${base - wave * 0.6} ${x + width * 0.5} ${base}S${x + width * 0.2} ${base + wave * 1.9} ${x} ${base + wave * 0.45}Z`;
}

function cloudPath(rect: Rect): string {
	const x = (value: number): number => rect.x + value * rect.width;
	const y = (value: number): number => rect.y + value * rect.height;
	return path`M${x(0.235)} ${y(1)}C${x(0.1)} ${y(1)} ${x(0)} ${y(0.85)} ${x(0)} ${y(0.67)}C${x(0)} ${y(0.51)} ${x(0.07)} ${y(0.38)} ${x(0.17)} ${y(0.345)}C${x(0.185)} ${y(0.14)} ${x(0.29)} ${y(0)} ${x(0.425)} ${y(0)}C${x(0.525)} ${y(0)} ${x(0.61)} ${y(0.075)} ${x(0.655)} ${y(0.195)}C${x(0.685)} ${y(0.175)} ${x(0.715)} ${y(0.165)} ${x(0.745)} ${y(0.165)}C${x(0.85)} ${y(0.165)} ${x(0.925)} ${y(0.285)} ${x(0.92)} ${y(0.435)}C${x(0.97)} ${y(0.485)} ${x(1)} ${y(0.575)} ${x(1)} ${y(0.68)}C${x(1)} ${y(0.86)} ${x(0.915)} ${y(1)} ${x(0.8)} ${y(1)}Z`;
}

function personPaths(rect: Rect): string {
	const { x, y, width, height } = rect;
	const centre = x + width / 2;
	const headRadius = Math.min(width * 0.27, height * 0.16);
	const top = y + headRadius * 2 + height * 0.06;
	const bodyHeight = y + height - top;
	const shoulder = Math.min(width / 2, bodyHeight * 0.55);
	const foot = Math.min(width * 0.12, bodyHeight * 0.2);
	const right = x + width;
	const bottom = y + height;
	return `${ellipsePath(centre, y + headRadius, headRadius, headRadius)}${path`M${x} ${top + shoulder}A${shoulder} ${shoulder} 0 0 1 ${x + shoulder} ${top}H${right - shoulder}A${shoulder} ${shoulder} 0 0 1 ${right} ${top + shoulder}V${bottom - foot}A${foot} ${foot} 0 0 1 ${right - foot} ${bottom}H${x + foot}A${foot} ${foot} 0 0 1 ${x} ${bottom - foot}Z`}`;
}

export function shapeOutline(geometry: GeometryName, rect: Rect, cornerRadius = 0): Outline {
	const { x, y, width, height } = rect;
	const right = x + width;
	const bottom = y + height;
	const middle = y + height / 2;
	const centre = x + width / 2;
	const inset = outlineInset(geometry, rect);
	const only = (outline: string, details: string[] = [], behind: string[] = []): Outline => ({
		outline,
		details,
		behind,
	});
	switch (geometry) {
		case 'rectangle':
		case 'rounded':
		case 'table':
		case 'text':
			return only(rectanglePath(rect, cornerRadius));
		case 'pill':
			return only(rectanglePath(rect, Math.min(width, height) / 2));
		case 'ellipse':
			return only(ellipsePath(centre, middle, width / 2, height / 2));
		case 'diamond':
			return only(
				polygon([
					[centre, y],
					[right, middle],
					[centre, bottom],
					[x, middle],
				]),
			);
		case 'parallelogram':
			return only(
				polygon([
					[x + inset, y],
					[right, y],
					[right - inset, bottom],
					[x, bottom],
				]),
			);
		case 'trapezoid':
			return only(
				polygon([
					[x, y],
					[right, y],
					[right - inset, bottom],
					[x + inset, bottom],
				]),
			);
		case 'hexagon':
			return only(
				polygon([
					[x + inset, y],
					[right - inset, y],
					[right, middle],
					[right - inset, bottom],
					[x + inset, bottom],
					[x, middle],
				]),
			);
		case 'triangle':
			return only(
				polygon([
					[centre, y],
					[right, bottom],
					[x, bottom],
				]),
			);
		case 'cylinder': {
			const radius = width / 2;
			return only(
				path`M${x} ${y + inset}A${radius} ${inset} 0 0 1 ${right} ${y + inset}V${bottom - inset}A${radius} ${inset} 0 0 1 ${x} ${bottom - inset}Z`,
				[path`M${x} ${y + inset}A${radius} ${inset} 0 0 0 ${right} ${y + inset}`],
			);
		}
		case 'queue': {
			const radius = height / 2;
			return only(
				path`M${x + inset} ${y}H${right - inset}A${inset} ${radius} 0 0 1 ${right - inset} ${bottom}H${x + inset}A${inset} ${radius} 0 0 1 ${x + inset} ${y}Z`,
				[path`M${right - inset} ${y}A${inset} ${radius} 0 0 0 ${right - inset} ${bottom}`],
			);
		}
		case 'document':
			return only(documentPath(rect, inset));
		case 'documents': {
			const step = documentsStep(rect);
			const pageAt = (index: number): string =>
				documentPath(
					{
						x: x + step * (2 - index),
						y: y + step * index,
						width: width - step * 2,
						height: height - step * 2,
					},
					inset,
				);
			return only(pageAt(2), [], [pageAt(0), pageAt(1)]);
		}
		case 'cloud':
			return only(cloudPath(rect));
		case 'note':
			return only(
				polygon([
					[x, y],
					[right, y],
					[right, bottom - inset],
					[right - inset, bottom],
					[x, bottom],
				]),
				[path`M${right} ${bottom - inset}H${right - inset}V${bottom}`],
			);
		case 'callout': {
			const base = bottom - inset;
			const r = Math.min(cornerRadius, width / 4, (height - inset) / 2);
			const tail = x + Math.max(r, width * 0.16);
			const tailWidth = Math.min(inset, width * 0.2);
			return only(
				path`M${x + r} ${y}H${right - r}A${r} ${r} 0 0 1 ${right} ${y + r}V${base - r}A${r} ${r} 0 0 1 ${right - r} ${base}H${tail + tailWidth}L${tail} ${bottom}V${base}H${x + r}A${r} ${r} 0 0 1 ${x} ${base - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`,
			);
		}
		case 'predefined-process':
			return only(rectanglePath(rect, cornerRadius), [
				path`M${x + inset} ${y}V${bottom}M${right - inset} ${y}V${bottom}`,
			]);
		case 'internal-storage':
			return only(rectanglePath(rect, cornerRadius), [
				path`M${x + inset} ${y}V${bottom}M${x} ${y + inset}H${right}`,
			]);
		case 'manual-input':
			return only(
				polygon([
					[x, y + inset],
					[right, y],
					[right, bottom],
					[x, bottom],
				]),
			);
		case 'delay':
			return only(
				path`M${x} ${y}H${right - inset}A${inset} ${height / 2} 0 0 1 ${right - inset} ${bottom}H${x}Z`,
			);
		case 'person':
			return only(personPaths(rect));
	}
}

function documentsStep(rect: Rect): number {
	return Math.min(6, rect.width * 0.06, rect.height * 0.08);
}

/** The part of a shape's rectangle where text reads well inside the outline. */
export function shapeTextRect(geometry: GeometryName, rect: Rect): Rect {
	const { width, height } = rect;
	const inset = outlineInset(geometry, rect);
	const padX = Math.min(10, width * 0.08);
	const padY = Math.min(6, height * 0.08);
	const within = (left: number, top: number, right: number, bottom: number): Rect => ({
		x: rect.x + left,
		y: rect.y + top,
		width: Math.max(1, width - left - right),
		height: Math.max(1, height - top - bottom),
	});
	const padded = (left = 0, top = 0, right = 0, bottom = 0): Rect =>
		within(left + padX, top + padY, right + padX, bottom + padY);
	switch (geometry) {
		case 'pill':
			return padded(Math.min(width, height) * 0.15, 0, Math.min(width, height) * 0.15);
		case 'ellipse':
			return within(width * 0.13, height * 0.14, width * 0.13, height * 0.14);
		case 'diamond':
			return within(width * 0.2, height * 0.22, width * 0.2, height * 0.22);
		case 'parallelogram':
		case 'trapezoid':
		case 'hexagon':
			return padded(inset * 0.7, 0, inset * 0.7);
		case 'triangle':
			return within(width * 0.21, height * 0.5, width * 0.21, height * 0.05);
		case 'cylinder':
			return padded(0, inset * 2, 0, inset * 0.6);
		case 'queue':
			return padded(inset * 0.6, 0, inset * 2);
		case 'document':
			return padded(0, 0, 0, inset * 1.5);
		case 'documents': {
			const step = documentsStep(rect);
			return padded(0, step * 2, step * 2, inset * 1.5);
		}
		case 'cloud':
			return within(width * 0.13, height * 0.3, width * 0.13, height * 0.1);
		case 'note':
			return within(
				Math.min(12, width * 0.1),
				Math.min(10, height * 0.1),
				Math.min(12, width * 0.1),
				Math.min(10, height * 0.1),
			);
		case 'callout':
			return padded(0, 0, 0, inset);
		case 'predefined-process':
			return padded(inset, 0, inset);
		case 'internal-storage':
			return padded(inset, inset);
		case 'manual-input':
			return padded(0, inset);
		case 'delay':
			return padded(0, 0, inset * 0.45);
		case 'text':
			return within(Math.min(4, padX), Math.min(5, padY), Math.min(4, padX), 0);
		default:
			return padded();
	}
}
