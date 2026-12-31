import { getShape } from '@chart/catalogue';
import type { ChartNode } from '../model/schema.ts';
import { measureText, textLines, wrapText } from '../text/measure.ts';
import { isTextBelow, nodeTextLayout } from './nodeText.ts';
import { tableNaturalSize } from './table.ts';

interface Size {
	width: number;
	height: number;
}

const widestWord = 240;
const widenings = [1, 1.25, 1.5, 2, 2.5];
const mostSteps = 20;
/** A last line shorter than this share of the longest one looks left behind. */
const strayShare = 0.4;
const mostExtraWidth = 80;
const extraWidthStep = 10;
/** To keep lines as they were typed, or a start or end shape in one row, it can grow this much. */
const mostExtraForLines = 160;
/** A heading goes on one line up to here. */
const widestHeading = 900;

/** The size at which all of a node's text shows inside it. Never smaller than the node is now. */
export function nodeSizeForText(node: ChartNode): Size {
	const shape = getShape(node.shape);
	const current = { width: node.width, height: node.height };
	if (shape.kind !== 'shape' || isTextBelow(shape) || node.text.trim() === '') return current;
	if (shape.geometry === 'table') {
		const natural = tableNaturalSize(node.text, nodeTextLayout(node).font);
		return {
			width: Math.max(current.width, natural.width),
			height: Math.max(current.height, natural.height),
		};
	}
	const width = widthForWords(node);
	let fitted = current;
	for (const widening of widenings) {
		fitted = growDown({ ...node, width: Math.ceil(width * widening) });
		if (fitted.height === current.height || fitted.height <= fitted.width * 0.75) break;
	}
	return fitted;
}

/**
 * The size for a new shape that nobody has sized. It is wider than usual where that keeps lines as
 * they were typed, or a short word from being left on a last line of its own.
 */
export function newNodeSizeForText(node: ChartNode): Size {
	if (node.shape === 'general.text') return headingSize(node);
	const typed = sizeForTypedLines(node);
	if (typed) return typed;
	const fitted = nodeSizeForText(node);
	if (!leavesStrayWord({ ...node, ...fitted })) return fitted;
	const widest = fitted.width + mostExtraWidth;
	for (let { width } = fitted; width < widest; width += extraWidthStep) {
		const wider = nodeSizeForText({ ...node, width: width + extraWidthStep });
		if (wider.width <= widest && !leavesStrayWord({ ...node, ...wider })) return wider;
	}
	return fitted;
}

/** Null when the lines fit already, or are too long to go without wrapping. */
function sizeForTypedLines(node: ChartNode): Size | null {
	const shape = getShape(node.shape);
	if (shape.kind !== 'shape' || isTextBelow(shape) || shape.geometry === 'table') return null;
	const typed = textLines(node.text).length;
	if (typed < 2 && shape.geometry !== 'pill') return null;
	const wraps = (width: number): boolean => nodeTextLayout({ ...node, width }).lines.length > typed;
	if (!wraps(node.width)) return null;
	const widest = node.width + mostExtraForLines;
	for (let width = node.width; width <= widest; width += extraWidthStep) {
		if (!wraps(width)) return nodeSizeForText({ ...node, width });
	}
	return null;
}

/** Text without a frame is a heading or a note, and one line suits those best. */
function headingSize(node: ChartNode): Size {
	const { area, font } = nodeTextLayout(node);
	const longest = Math.max(...textLines(node.text).map((line) => measureText(line, font)));
	const width = Math.ceil(longest) + node.width - area.width + 1;
	return nodeSizeForText({
		...node,
		width: Math.max(node.width, Math.min(widestHeading, width)),
	});
}

/** Only for text set in the middle, because a paragraph may well end in a short line. */
function leavesStrayWord(node: ChartNode): boolean {
	const { area, anchor, font, isBelow } = nodeTextLayout(node);
	if (isBelow || anchor !== 'middle') return false;
	return textLines(node.text).some((line) => {
		const widths = wrapText(line, area.width, font).map((part) => measureText(part, font));
		return (widths.at(-1) ?? 0) < Math.max(...widths) * strayShare;
	});
}

/** Wide enough that no ordinary word has to be cut. */
function widthForWords(node: ChartNode): number {
	const { font } = nodeTextLayout(node);
	const words = textLines(node.text).flatMap((line) => line.split(/\s+/));
	const widest = Math.min(widestWord, Math.max(...words.map((word) => measureText(word, font))));
	let { width } = node;
	for (let step = 0; step < mostSteps; step += 1) {
		const missing = widest - nodeTextLayout({ ...node, width }).area.width;
		if (missing <= 0) break;
		width += Math.ceil(missing);
	}
	return width;
}

function growDown(node: ChartNode): Size {
	let { height } = node;
	for (let step = 0; step < mostSteps; step += 1) {
		const { area, covers } = nodeTextLayout({ ...node, height });
		const missing = (covers?.height ?? 0) - area.height;
		if (missing <= 0.5) break;
		height += Math.ceil(missing);
	}
	return { width: node.width, height };
}
