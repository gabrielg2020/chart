import { getShape } from '@chart/catalogue';
import {
	Baseline,
	type ChartNode,
	FontStack,
	type Id,
	isTextBelow,
	LineHeight,
	layoutTable,
	nodeScene,
	nodeSizeForText,
	nodeTextArea,
	nodeTextLayout,
	type Page,
	type Primitive,
	patchEdges,
	patchNodes,
	type TextArea,
	type Theme,
} from '@chart/diagram';

const mostSteps = 20;

/** The height at which the text stops spilling out, with the width left as the owner set it. */
function heightForText(node: ChartNode): number {
	let { height } = node;
	// The room for text grows more slowly than some shapes do, a diamond for one.
	for (let step = 0; step < mostSteps; step++) {
		const { area, covers } = nodeTextLayout({ ...node, height });
		const missing = (covers?.height ?? 0) - area.height;
		if (missing <= 0.5) break;
		height += Math.ceil(missing);
	}
	return height;
}

/** Sets the text of a shape or line, and makes the shape big enough to show it all. */
export function withText(page: Page, id: Id, text: string): Page {
	const typed = patchEdges(patchNodes(page, [id], { text }), [id], { text });
	const node = typed.nodes[id];
	const shape = node && getShape(node.shape);
	if (!node || shape?.kind !== 'shape' || isTextBelow(shape)) return typed;
	const size = shape.geometry === 'table' ? nodeSizeForText(node) : { height: heightForText(node) };
	return patchNodes(typed, [id], size);
}

/** Rows of the same height, which a text box can match. Dividers are drawn once typing is over. */
function withEvenRows(node: ChartNode): ChartNode {
	return { ...node, text: node.text.replaceAll(/^[ \t]*-{3,}[ \t]*$/gm, '') };
}

/** What to draw under the text box: the shape without its text, but a table keeps its rows. */
export function sceneWhileTyping(node: ChartNode, theme: Theme): Primitive[] {
	if (!isTable(node)) return nodeScene({ ...node, text: '' }, theme);
	return nodeScene(withEvenRows(node), theme).filter(({ type }) => type !== 'text');
}

export interface TextBoxPlace extends TextArea {
	/** In pixels at 100%. */
	lineHeight: number;
	wraps: boolean;
}

/** Where the text box goes and how it is set, so that its letters land on the drawn ones. */
export function textBoxOf(node: ChartNode, theme: Theme): TextBoxPlace {
	const area = nodeTextArea(node, theme);
	const lineHeight = area.fontSize * LineHeight;
	if (!isTable(node)) return { ...area, lineHeight, wraps: true };
	const { header, rows } = layoutTable(withEvenRows(node), nodeTextLayout(node).font);
	const rowHeight = rows[0]?.height ?? lineHeight;
	const y = header.y + Math.max(0, header.height - rowHeight);
	const height = node.y + node.height - y;
	return {
		...area,
		y,
		height,
		anchor: 'start',
		verticalAlign: 'top',
		lineHeight: rowHeight,
		wraps: false,
	};
}

const shifts = new Map<string, number>();

/**
 * How far down a text box has to move for its letters to sit where the drawing puts them. Browsers
 * round the measurements of a font in their own ways, so this asks where the baseline ended up.
 */
export function baselineShift(fontSize: number, lineHeight: number): number {
	const key = `${fontSize} ${lineHeight}`;
	const known = shifts.get(key);
	if (known !== undefined) return known;
	const line = document.createElement('div');
	const mark = document.createElement('span');
	line.style.cssText = `position:absolute;visibility:hidden;font:${fontSize}px/${lineHeight}px ${FontStack}`;
	mark.style.cssText = 'display:inline-block;width:0;height:0';
	line.append(mark, 'x');
	document.body.append(line);
	const drawn = (lineHeight - fontSize * LineHeight) / 2 + fontSize * Baseline;
	const actual = mark.getBoundingClientRect().bottom - line.getBoundingClientRect().top;
	line.remove();
	shifts.set(key, drawn - actual);
	return drawn - actual;
}

function isTable(node: ChartNode): boolean {
	const shape = getShape(node.shape);
	return shape.kind === 'shape' && shape.geometry === 'table';
}
