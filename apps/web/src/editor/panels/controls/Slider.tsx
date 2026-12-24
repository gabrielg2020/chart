import type { CSSProperties, ReactElement } from 'react';
import { useCanvasController } from '../../canvas/CanvasContext.ts';
import type { SharedValue } from '../logic/sharedValue.ts';
import styles from './controls.module.css';

export interface SliderProps {
	label: string;
	value: SharedValue<number | undefined>;
	fallback: number;
	min: number;
	max: number;
	step: number;
	onChange: (value: number) => void;
	disabled?: boolean;
}

export function Slider({
	label,
	value,
	fallback,
	min,
	max,
	step,
	onChange,
	disabled,
}: SliderProps): ReactElement {
	const canvas = useCanvasController();
	const shown = value.mixed ? max : (value.value ?? fallback);
	const filled = { '--filled': `${((shown - min) / (max - min)) * 100}%` } as CSSProperties;
	return (
		<input
			type="range"
			className={styles.slider}
			style={filled}
			aria-label={label}
			aria-valuetext={value.mixed ? 'Mixed' : undefined}
			data-mixed={value.mixed || undefined}
			min={min}
			max={max}
			step={step}
			value={shown}
			disabled={disabled}
			onChange={(event) => onChange(event.target.valueAsNumber)}
			// Shortcuts such as undo leave input boxes alone, so a drag should not end inside one.
			onPointerUp={() => canvas.focus()}
		/>
	);
}
