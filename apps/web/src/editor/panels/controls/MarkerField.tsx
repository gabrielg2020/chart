import {
	createEdge,
	createPage,
	edgeScene,
	type Marker,
	type Primitive,
	routePage,
	type Theme,
} from '@chart/diagram';
import { ChevronDown } from 'lucide-react';
import { type KeyboardEvent, type ReactElement, useMemo } from 'react';
import { PopoverButton } from '../../../components/Popover.tsx';
import { useTheme } from '../../../theme/theme.ts';
import { Scene } from '../../canvas/PrimitiveView.tsx';
import { MarkerLabels, MarkerOrder } from '../logic/markers.ts';
import type { SharedValue } from '../logic/sharedValue.ts';
import styles from './controls.module.css';

type LineEnd = 'start' | 'end';

function markerPicture(marker: Marker, end: LineEnd, theme: Theme): Primitive[] {
	const edge = createEdge({
		id: 'picture',
		source: { type: 'point', x: 2, y: 8 },
		target: { type: 'point', x: 38, y: 8 },
		routing: 'straight',
		startMarker: end === 'start' ? marker : 'none',
		endMarker: end === 'end' ? marker : 'none',
	});
	const route = routePage(createPage({ edges: { picture: edge } })).get(edge.id);
	return route ? edgeScene(edge, route, theme).line : [];
}

function MarkerPicture({ marker, end }: { marker: Marker; end: LineEnd }): ReactElement {
	const { theme } = useTheme();
	const items = useMemo(() => markerPicture(marker, end, theme), [marker, end, theme]);
	return (
		<svg width="40" height="16" viewBox="0 0 40 16" aria-hidden="true">
			<Scene primitives={items} />
		</svg>
	);
}

export interface MarkerFieldProps {
	label: string;
	end: LineEnd;
	value: SharedValue<Marker | undefined>;
	onChange: (marker: Marker) => void;
}

/** What is drawn at one end of a line, chosen by its picture. */
export function MarkerField({ label, end, value, onChange }: MarkerFieldProps): ReactElement {
	const marker = value.mixed ? null : (value.value ?? 'none');
	const name = marker ? MarkerLabels[marker] : 'Mixed';
	return (
		<PopoverButton
			label={label}
			align="end"
			content={(close) => (
				<MarkerChoices
					label={label}
					end={end}
					chosen={marker}
					onChoose={(next) => {
						onChange(next);
						close();
					}}
				/>
			)}
		>
			{(props) => (
				<button
					type="button"
					className={styles.markerButton}
					aria-label={`${label}: ${name}`}
					title={name}
					{...props}
				>
					{marker ? <MarkerPicture marker={marker} end={end} /> : name}
					<ChevronDown size={14} aria-hidden />
				</button>
			)}
		</PopoverButton>
	);
}

interface MarkerChoicesProps {
	label: string;
	end: LineEnd;
	chosen: Marker | null;
	onChoose: (marker: Marker) => void;
}

function MarkerChoices({ label, end, chosen, onChoose }: MarkerChoicesProps): ReactElement {
	const moveFocus = (event: KeyboardEvent<HTMLElement>): void => {
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (!step) return;
		event.preventDefault();
		const buttons = [...event.currentTarget.querySelectorAll('button')];
		const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
		buttons[(from + step + buttons.length) % buttons.length]?.focus();
	};
	return (
		<div role="listbox" aria-label={label} className={styles.markers} onKeyDown={moveFocus}>
			{MarkerOrder.map((marker) => (
				<button
					key={marker}
					type="button"
					role="option"
					aria-selected={marker === chosen}
					data-autofocus={marker === chosen || undefined}
					className={styles.markerChoice}
					onClick={() => onChoose(marker)}
				>
					<MarkerPicture marker={marker} end={end} />
					{MarkerLabels[marker]}
				</button>
			))}
		</div>
	);
}
