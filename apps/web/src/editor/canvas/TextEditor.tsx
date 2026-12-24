import { isContainerShape } from '@chart/catalogue';
import {
	backgroundAt,
	edgeTextArea,
	edgeTextLayout,
	FontStack,
	Limits,
	LineHeight,
	type Page,
	type Rect,
	type RouteMap,
	type Theme,
} from '@chart/diagram';
import {
	type CSSProperties,
	type KeyboardEvent,
	type ReactElement,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import { useEditor, useEditorActions, useViewport } from '../state/EditorContext.ts';
import type { TextEditing } from '../state/editorStore.ts';
import { toScreenPoint } from '../state/viewport.ts';
import { useCanvasController } from './CanvasContext.ts';
import { runCommand } from './commands.ts';
import { OwnPointerAttribute } from './PointerHandler.ts';
import { paintOrderOf } from './sceneCache.ts';
import { matchesShortcut } from './shortcuts.ts';
import styles from './TextEditor.module.css';
import { baselineShift, type TextBoxPlace, textBoxOf, withText } from './textFit.ts';

export interface TextEditorProps {
	page: Page;
	routes: RouteMap;
	theme: Theme;
}

/** The text box that opens over a shape or line, set exactly like the text it stands in for. */
export function TextEditor(props: TextEditorProps): ReactElement | null {
	const editing = useEditor((state) => state.editingText);
	return editing && <TextBox key={editing.id} editing={editing} {...props} />;
}

const justify = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const;
const textAlign = { start: 'left', middle: 'center', end: 'right' } as const;

/** Space that keeps the text on a line readable while the line runs behind it. */
const backingPadding = { x: 4, y: 1 };

interface Placement {
	text: string;
	area: TextBoxPlace;
	/** What the letters cover and the colour under them, for text with a line running behind it. */
	backing: (Rect & { colour: string }) | null;
}

function placementOf(id: string, { page, routes, theme }: TextEditorProps): Placement | null {
	const node = page.nodes[id];
	if (node) return { text: node.text, area: textBoxOf(node, theme), backing: null };
	const edge = page.edges[id];
	const route = routes.get(id);
	if (!edge || !route) return null;
	const { covers } = edgeTextLayout(edge, route);
	const colour = backgroundAt(paintOrderOf(page).containers, route.labelPoint, theme);
	const area = edgeTextArea(edge, route, theme);
	return {
		text: edge.text,
		area: { ...area, lineHeight: area.fontSize * LineHeight, wraps: true },
		backing: covers && { ...covers, colour },
	};
}

function TextBox({
	editing,
	...props
}: TextEditorProps & { editing: TextEditing }): ReactElement | null {
	const controller = useCanvasController();
	const actions = useEditorActions();
	const viewport = useViewport((state) => state.viewport);
	const box = useRef<HTMLTextAreaElement>(null);
	const placement = placementOf(editing.id, props);
	const [text, setText] = useState(() => editing.startWith ?? placement?.text ?? '');

	useLayoutEffect(() => {
		box.current?.focus({ preventScroll: true });
		box.current?.select();
	}, []);

	const fontSize = placement?.area.fontSize;
	const width = placement?.area.width;
	const lineHeight = placement?.area.lineHeight;
	const wraps = placement?.area.wraps ?? true;
	// biome-ignore lint/correctness/useExhaustiveDependencies: each of these changes how tall the text is
	useLayoutEffect(() => {
		const element = box.current;
		if (!element || lineHeight === undefined) return;
		element.style.height = '0';
		// Text that does not wrap would scroll sideways out of sight in a box narrower than itself.
		element.style.width = '';
		if (!wraps) element.style.width = `${element.scrollWidth}px`;
		// The browser rounds this to whole pixels, enough to move text that is centred.
		const lines = Math.max(1, Math.round(element.scrollHeight / lineHeight));
		element.style.height = `${lines * lineHeight}px`;
	}, [text, fontSize, width, lineHeight, wraps]);

	if (!placement) return null;
	const { area, backing } = placement;
	const node = props.page.nodes[editing.id];
	/** The text of a line and the title of a container are names, so Enter finishes them. */
	const isName = !node || isContainerShape(node.shape);

	const type = (next: string): void => {
		setText(next);
		actions.preview((page) => withText(page, editing.id, next));
	};

	const finish = (): void => {
		controller.finishText();
		controller.focus();
	};

	const handleKey = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
		event.stopPropagation();
		if (event.nativeEvent.isComposing) return;
		const isEnter = event.key === 'Enter';
		const finishes =
			event.key === 'Escape' ||
			event.key === 'Tab' ||
			(isEnter && (event.ctrlKey || event.metaKey || (isName && !event.shiftKey)));
		if (finishes) {
			event.preventDefault();
			finish();
			return;
		}
		for (const [shortcut, command] of [
			['Mod+B', 'bold'],
			['Mod+I', 'italic'],
		] as const) {
			if (!matchesShortcut(shortcut, event.nativeEvent)) continue;
			event.preventDefault();
			actions.commitPreview();
			runCommand(command, controller.context);
		}
	};

	const corner = toScreenPoint(viewport, area);
	const placed: CSSProperties = {
		left: corner.x,
		top: corner.y,
		width: area.width,
		height: area.height,
		transform: `scale(${viewport.zoom})`,
		justifyContent: justify[area.verticalAlign],
	};
	return (
		<div className={styles.area} style={placed}>
			{backing && (
				<div
					className={styles.backing}
					style={{
						left: backing.x - area.x - backingPadding.x,
						top: backing.y - area.y - backingPadding.y,
						width: backing.width + backingPadding.x * 2,
						height: backing.height + backingPadding.y * 2,
						background: backing.colour,
					}}
				/>
			)}
			<textarea
				ref={box}
				{...{ [OwnPointerAttribute]: '' }}
				data-testid="text-editor"
				aria-label="Text"
				className={styles.text}
				style={{
					top: baselineShift(area.fontSize, area.lineHeight),
					textAlign: textAlign[area.anchor],
					fontFamily: FontStack,
					fontSize: area.fontSize,
					fontWeight: area.fontWeight,
					fontStyle: area.italic ? 'italic' : 'normal',
					lineHeight: `${area.lineHeight}px`,
					whiteSpace: area.wraps ? 'pre-wrap' : 'pre',
					color: area.fill === 'none' ? 'var(--ink)' : area.fill,
				}}
				maxLength={Limits.textLength}
				value={text}
				rows={1}
				spellCheck={false}
				onChange={(event) => type(event.target.value)}
				onKeyDown={handleKey}
				onBlur={() => {
					// Switching to another window keeps focus here, and the text box stays open.
					if (document.activeElement !== box.current) controller.finishText();
				}}
			/>
		</div>
	);
}
