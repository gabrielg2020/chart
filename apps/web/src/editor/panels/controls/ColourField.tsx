import {
	type Colour,
	type PaletteName,
	PaletteNames,
	PaletteSwatches,
	type Theme,
} from '@chart/diagram';
import type { CSSProperties, ReactElement } from 'react';
import { PopoverButton } from '../../../components/Popover.tsx';
import { useTheme } from '../../../theme/theme.ts';
import { colourName, isHexColour, PaletteLabels, parseHexColour, White } from '../logic/colours.ts';
import type { ColouredPart } from '../logic/elementLook.ts';
import type { SharedValue } from '../logic/sharedValue.ts';
import styles from './controls.module.css';
import { useDraft } from './useDraft.ts';

export interface ColourFieldProps {
	label: string;
	paints: ColouredPart;
	value: SharedValue<Colour | undefined>;
	/** The CSS colour it comes out as. */
	resolved: SharedValue<string | undefined>;
	/** The CSS colour it would have without one of its own. Only asked for once the choices open. */
	defaultsTo: () => SharedValue<string | undefined>;
	/** `undefined` clears the field, so the shape goes back to its own colour. */
	onChange: (colour: Colour | undefined) => void;
	/** Text has no use for it. */
	allowNone?: boolean;
	disabled?: boolean;
}

/** Default comes separately, because what it looks like depends on the shape. */
const paletteChoices = PaletteNames.filter((name) => name !== 'default');

function paletteStyle(name: PaletteName, paints: ColouredPart, theme: Theme): CSSProperties {
	const swatch = PaletteSwatches[name][theme];
	return paints === 'fill'
		? { background: swatch.fill, boxShadow: `inset 0 0 0 1.5px ${swatch.stroke}` }
		: { background: swatch[paints] };
}

export function ColourField({
	label,
	paints,
	value,
	resolved,
	defaultsTo,
	onChange,
	allowNone = false,
	disabled,
}: ColourFieldProps): ReactElement {
	const name = value.mixed ? 'Mixed' : colourName(value.value);
	return (
		<PopoverButton
			label={label}
			placement="beside"
			content={(close) => (
				<ColourChoices
					label={label}
					paints={paints}
					value={value}
					allowNone={allowNone}
					defaultsTo={defaultsTo}
					onChange={onChange}
					onDone={close}
				/>
			)}
		>
			{(props) => (
				<button
					type="button"
					className={styles.colourButton}
					aria-label={`${label}: ${name}`}
					disabled={disabled}
					{...props}
				>
					<Swatch colour={resolved} />
					<span className={styles.colourName}>{name}</span>
				</button>
			)}
		</PopoverButton>
	);
}

function Swatch({ colour }: { colour: SharedValue<string | undefined> }): ReactElement {
	const shown = colour.mixed ? 'mixed' : colour.value;
	const isPlain = shown !== 'mixed' && shown !== 'none';
	return (
		<span
			className={styles.swatch}
			data-kind={isPlain ? undefined : shown}
			style={isPlain ? { background: shown } : undefined}
		/>
	);
}

interface ColourChoicesProps extends Omit<ColourFieldProps, 'disabled' | 'resolved'> {
	onDone: () => void;
}

function ColourChoices({
	label,
	paints,
	value,
	onChange,
	defaultsTo,
	allowNone,
	onDone,
}: ColourChoicesProps): ReactElement {
	const { theme } = useTheme();
	const colour = value.mixed ? null : value.value;
	const custom = colour && isHexColour(colour) ? colour : null;
	const typed = useDraft(custom ?? '', (text) => {
		const parsed = parseHexColour(text);
		if (parsed && parsed !== custom) onChange(parsed);
	});

	const choose = (next: Colour | undefined): void => {
		onChange(next);
		onDone();
	};

	return (
		<div className={styles.colours}>
			<div className={styles.plainChoices}>
				<button
					type="button"
					className={styles.colourChoice}
					aria-pressed={!value.mixed && (colour ?? 'default') === 'default'}
					onClick={() => choose(undefined)}
				>
					<Swatch colour={defaultsTo()} />
					Default
				</button>
				{allowNone && (
					<button
						type="button"
						className={styles.colourChoice}
						aria-pressed={colour === 'none'}
						onClick={() => choose('none')}
					>
						<Swatch colour={{ mixed: false, value: 'none' }} />
						None
					</button>
				)}
			</div>
			<div className={styles.palette}>
				<button
					type="button"
					className={styles.paletteChoice}
					aria-label={colourName(White)}
					title={colourName(White)}
					aria-pressed={custom?.toLowerCase() === White}
					onClick={() => choose(White)}
				>
					<span className={styles.swatch} data-kind="white" />
				</button>
				{paletteChoices.map((name) => (
					<button
						key={name}
						type="button"
						className={styles.paletteChoice}
						aria-label={PaletteLabels[name]}
						title={PaletteLabels[name]}
						aria-pressed={colour === name}
						onClick={() => choose(name)}
					>
						<span className={styles.swatch} style={paletteStyle(name, paints, theme)} />
					</button>
				))}
			</div>
			<div className={styles.customColour}>
				<input
					type="color"
					aria-label={`Any ${label.toLowerCase()}`}
					title="Pick any colour"
					value={custom ?? '#7f8da3'}
					onChange={(event) => onChange(event.target.value)}
				/>
				<input
					type="text"
					className={styles.hex}
					aria-label="Colour code"
					placeholder="#1a2b3c"
					maxLength={9}
					spellCheck={false}
					value={typed.text}
					onChange={(event) => typed.type(event.target.value)}
					onBlur={typed.commit}
					onKeyDown={(event) => {
						if (event.key !== 'Enter') return;
						// Focus goes back to the button that opened this, which Enter would then press.
						event.preventDefault();
						typed.commit();
						if (parseHexColour(typed.text)) onDone();
					}}
				/>
			</div>
		</div>
	);
}
