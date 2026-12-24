import { getShape } from '@chart/catalogue';
import type { ChartNode } from '../model/schema.ts';
import { measureText, textLines } from '../text/measure.ts';
import { isTextBelow, nodeTextLayout } from './nodeText.ts';
import { tableNaturalSize } from './table.ts';

interface Size {
	width: number;
	height: number;
}

const widestWord = 240;
const widenings = [1, 1.25, 1.5, 2, 2.5];
const mostSteps = 20;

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
