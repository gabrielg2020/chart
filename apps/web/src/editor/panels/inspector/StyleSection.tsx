import type { StrokeStyle } from '@chart/diagram';
import {
	AlignVerticalJustifyCenter,
	AlignVerticalJustifyEnd,
	AlignVerticalJustifyStart,
	Bold,
	Italic,
	Paintbrush,
	PaintRoller,
	TextAlignCenter,
	TextAlignEnd,
	TextAlignStart,
} from 'lucide-react';
import { type ReactElement, useMemo } from 'react';
import { IconButton } from '../../../components/Button.tsx';
import { Segmented, type SegmentedOption } from '../../../components/Segmented.tsx';
import { useTheme } from '../../../theme/theme.ts';
import { useCommand } from '../../canvas/index.ts';
import { ColourField } from '../controls/ColourField.tsx';
import { NumberField } from '../controls/NumberField.tsx';
import { Row, Section } from '../controls/Section.tsx';
import { Slider } from '../controls/Slider.tsx';
import {
	defaultColour,
	type ElementLook,
	lookOfEdge,
	lookOfNode,
	type NodeLookDetails,
} from '../logic/elementLook.ts';
import { acceptsCorners, acceptsVerticalAlignment } from '../logic/shapeAbilities.ts';
import { type SharedValue, sharedValue } from '../logic/sharedValue.ts';
import styles from './inspector.module.css';
import { usePatch } from './usePatch.ts';
import type { SelectedElements } from './useSelection.ts';

function strokePicture(dash: string | undefined): ReactElement {
	return (
		<svg width="26" height="16" viewBox="0 0 26 16" aria-hidden="true">
			<path d="M1 8H25" stroke="currentColor" strokeWidth="1.8" strokeDasharray={dash} />
		</svg>
	);
}

const strokeStyles: SegmentedOption<StrokeStyle>[] = [
	{ value: 'solid', label: 'Solid', picture: strokePicture(undefined) },
	{ value: 'dashed', label: 'Dashed', picture: strokePicture('5.5 3.7') },
	{ value: 'dotted', label: 'Dotted', picture: strokePicture('2 2.4') },
];
const alignments: SegmentedOption<NodeLookDetails['align']>[] = [
	{ value: 'left', label: 'Align text left', icon: TextAlignStart },
	{ value: 'centre', label: 'Centre text', icon: TextAlignCenter },
	{ value: 'right', label: 'Align text right', icon: TextAlignEnd },
];
const verticalAlignments: SegmentedOption<NodeLookDetails['verticalAlign']>[] = [
	{ value: 'top', label: 'Text at the top', icon: AlignVerticalJustifyStart },
	{ value: 'middle', label: 'Text in the middle', icon: AlignVerticalJustifyCenter },
	{ value: 'bottom', label: 'Text at the bottom', icon: AlignVerticalJustifyEnd },
];

function known<Value>(shared: SharedValue<Value | undefined>): Value | null {
	return shared.mixed ? null : (shared.value ?? null);
}

/** Colours, line and text, for shapes and lines together. */
export function StyleSection({ selected }: { selected: SelectedElements }): ReactElement {
	const { theme } = useTheme();
	const patch = usePatch(selected);
	const { nodes, edges } = selected;
	const nodeLooks = useMemo(() => nodes.map((node) => lookOfNode(node, theme)), [nodes, theme]);
	const looks = useMemo(
		(): ElementLook[] => [...nodeLooks, ...edges.map((edge) => lookOfEdge(edge, theme))],
		[nodeLooks, edges, theme],
	);
	const onlyNodes = edges.length === 0;
	const hasLine = looks.some((look) => look.stroke !== 'none');
	const width = sharedValue(looks, (look) => look.strokeWidth);
	const opacity = sharedValue(looks, (look) => Math.round(look.opacity * 100));

	return (
		<>
			<Section title="Style" actions={<StyleClipboard />}>
				{nodes.length > 0 && (
					<Row label="Fill">
						<ColourField
							label="Fill"
							paints="fill"
							allowNone
							value={sharedValue(nodeLooks, (look) => look.chosenFill)}
							resolved={sharedValue(nodeLooks, (look) => look.fill)}
							defaultsTo={() => sharedValue(nodes, (node) => defaultColour(node, 'fill', theme))}
							onChange={(fill) => patch.nodes('fill', { style: { fill: fill ?? null } })}
						/>
					</Row>
				)}
				<Row label="Line">
					<ColourField
						label="Line colour"
						paints="stroke"
						allowNone={onlyNodes}
						value={sharedValue(looks, (look) => look.chosen.stroke)}
						resolved={sharedValue(looks, (look) => look.stroke)}
						defaultsTo={() =>
							sharedValue([...nodes, ...edges], (element) =>
								defaultColour(element, 'stroke', theme),
							)
						}
						onChange={(stroke) => patch.style('stroke', { stroke: stroke ?? null })}
					/>
					{hasLine && (
						<div className={styles.lineWidth}>
							<NumberField
								label="Line width"
								value={width}
								min={onlyNodes ? 0 : 0.5}
								max={20}
								step={0.5}
								onChange={(strokeWidth) =>
									patch.style('strokeWidth', { strokeWidth: strokeWidth ?? null })
								}
							/>
						</div>
					)}
				</Row>
				{hasLine && (
					<Row label="Line style">
						<Segmented
							label="Line style"
							options={strokeStyles}
							value={known(sharedValue(looks, (look) => look.strokeStyle))}
							onChange={(strokeStyle) => patch.style('strokeStyle', { strokeStyle })}
						/>
					</Row>
				)}
				{nodes.length > 0 && nodes.every(acceptsCorners) && (
					<Row label="Corners">
						<NumberField
							label="Corner radius"
							value={sharedValue(nodeLooks, (look) => look.cornerRadius)}
							min={0}
							max={200}
							onChange={(cornerRadius) =>
								patch.nodes('cornerRadius', { style: { cornerRadius: cornerRadius ?? null } })
							}
						/>
					</Row>
				)}
				<Row label="Opacity">
					<Slider
						label="Opacity"
						value={opacity}
						fallback={100}
						min={0}
						max={100}
						step={5}
						onChange={(percent) => patch.style('opacity', { opacity: opacityFrom(percent) })}
					/>
					<div className={styles.narrowField}>
						<NumberField
							label="Opacity in per cent"
							value={opacity}
							unit="%"
							min={0}
							max={100}
							step={5}
							onChange={(percent) => patch.style('opacity', { opacity: opacityFrom(percent) })}
						/>
					</div>
				</Row>
			</Section>
			<TextStyle selected={selected} looks={looks} nodeLooks={nodeLooks} />
		</>
	);
}

/** Carries a look from one shape or line to others. */
function StyleClipboard(): ReactElement {
	const copy = useCommand('copyStyle');
	const paste = useCommand('pasteStyle');
	const buttons = [
		{ command: copy, icon: Paintbrush },
		{ command: paste, icon: PaintRoller },
	];
	return (
		<div className={styles.toggles}>
			{buttons.map(({ command, icon }) => (
				<IconButton
					key={command.id}
					icon={icon}
					label={command.label}
					{...(command.shortcut ? { shortcut: command.shortcut } : {})}
					className={styles.small}
					disabled={!command.enabled}
					onClick={command.run}
				/>
			))}
		</div>
	);
}

/** Null at full strength, so the chart holds nothing it does not need. */
function opacityFrom(percent: number | undefined): number | null {
	return percent === undefined || percent >= 100 ? null : percent / 100;
}

interface TextStyleProps {
	selected: SelectedElements;
	looks: ElementLook[];
	nodeLooks: NodeLookDetails[];
}

function TextStyle({ selected, looks, nodeLooks }: TextStyleProps): ReactElement {
	const { theme } = useTheme();
	const patch = usePatch(selected);
	const { nodes, edges } = selected;
	const bold = known(sharedValue(looks, (look) => look.bold)) === true;
	const italic = known(sharedValue(looks, (look) => look.italic)) === true;
	return (
		<Section title="Text">
			<Row label="Colour">
				<ColourField
					label="Text colour"
					paints="text"
					value={sharedValue(looks, (look) => look.chosen.text)}
					resolved={sharedValue(looks, (look) => look.text)}
					defaultsTo={() =>
						sharedValue([...nodes, ...edges], (element) => defaultColour(element, 'text', theme))
					}
					onChange={(textColour) => patch.style('textColour', { textColour: textColour ?? null })}
				/>
			</Row>
			<Row label="Size">
				<NumberField
					label="Text size"
					value={sharedValue(looks, (look) => look.fontSize)}
					min={6}
					max={200}
					onChange={(fontSize) => patch.style('fontSize', { fontSize: fontSize ?? null })}
				/>
				<div className={styles.toggles}>
					<IconButton
						icon={Bold}
						label="Bold"
						shortcut="Ctrl+B"
						pressed={bold}
						onClick={() => patch.style('bold', { bold: !bold })}
					/>
					<IconButton
						icon={Italic}
						label="Italic"
						shortcut="Ctrl+I"
						pressed={italic}
						onClick={() => patch.style('italic', { italic: !italic })}
					/>
				</div>
			</Row>
			{edges.length === 0 && (
				<Row label="Align">
					<Segmented
						label="Align text"
						options={alignments}
						value={known(sharedValue(nodeLooks, (look) => look.align))}
						onChange={(align) => patch.nodes('align', { style: { align } })}
					/>
				</Row>
			)}
			{edges.length === 0 && nodes.every(acceptsVerticalAlignment) && (
				<Row label="Position">
					<Segmented
						label="Position of the text"
						options={verticalAlignments}
						value={known(sharedValue(nodeLooks, (look) => look.verticalAlign))}
						onChange={(verticalAlign) => patch.nodes('verticalAlign', { style: { verticalAlign } })}
					/>
				</Row>
			)}
		</Section>
	);
}
