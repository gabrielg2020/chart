import { getShape } from '@chart/catalogue';
import { edgeTextFont } from '../geometry/edgeText.ts';
import { nodeTextLayout } from '../geometry/nodeText.ts';
import type { Page } from '../model/schema.ts';
import type { TextFont } from '../text/measure.ts';
import { iconFor } from './nodeLook.ts';
import type { Theme } from './types.ts';

/** Every catalogue icon a page draws, for loading them before an export. */
export function pageIcons(page: Page, theme: Theme): string[] {
	const icons = new Set<string>();
	for (const node of Object.values(page.nodes)) {
		const shape = getShape(node.shape);
		const icon = shape.kind === 'shape' ? undefined : iconFor(shape, theme);
		if (icon) icons.add(icon);
	}
	return [...icons];
}

export type FontFace = Pick<TextFont, 'bold' | 'italic'>;

/** Every style of the font a page draws text in, for putting only those in an export. */
export function pageFontFaces(page: Page): FontFace[] {
	const faces = new Map<string, FontFace>();
	const add = ({ bold, italic }: FontFace): void => {
		faces.set(`${bold} ${italic}`, { bold, italic });
	};
	for (const node of Object.values(page.nodes)) {
		const { font, covers } = nodeTextLayout(node);
		if (!covers) continue;
		add(font);
		const shape = getShape(node.shape);
		if (shape.kind === 'shape' && shape.geometry === 'table') add({ ...font, bold: true });
	}
	for (const edge of Object.values(page.edges)) {
		if (edge.text.trim() !== '') add(edgeTextFont(edge));
	}
	return [...faces.values()];
}
