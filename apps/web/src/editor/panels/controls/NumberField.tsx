import type { KeyboardEvent, ReactElement, ReactNode } from 'react';
import { parseNumber } from '../logic/parseNumber.ts';
import type { SharedValue } from '../logic/sharedValue.ts';
import styles from './controls.module.css';
import { useDraft } from './useDraft.ts';

export interface NumberFieldProps {
	label: string;
	/** Short mark inside the box, such as `X`. The label is still read out. */
	mark?: ReactNode;
	value: SharedValue<number | undefined>;
	/** Shown faintly while nothing has been chosen. */
	fallback?: number;
	min: number;
	max: number;
	step?: number;
	unit?: string;
	/** `undefined` means the box was cleared, to go back to the default. */
	onChange: (value: number | undefined) => void;
	/** Set when clearing the box should do nothing, as with a position. */
	required?: boolean;
	disabled?: boolean;
}

function display(value: SharedValue<number | undefined>): string {
	return value.mixed || value.value === undefined
		? ''
		: String(Math.round(value.value * 100) / 100);
}

export function NumberField({
	label,
	mark,
	value,
	fallback,
	min,
	max,
	step = 1,
	unit,
	onChange,
	required,
	disabled,
}: NumberFieldProps): ReactElement {
	const shown = display(value);
	const clamp = (number: number): number => Math.min(max, Math.max(min, number));

	const draft = useDraft(shown, (typed) => {
		if (typed.trim() === '') {
			if (!required) onChange(undefined);
			return;
		}
		const parsed = parseNumber(typed);
		if (parsed !== null && String(clamp(parsed)) !== shown) onChange(clamp(parsed));
	});

	const handleKey = (event: KeyboardEvent<HTMLInputElement>): void => {
		if (event.key === 'Enter') {
			draft.commit();
			event.currentTarget.select();
			return;
		}
		if (event.key === 'Escape' && draft.isTyping) {
			event.stopPropagation();
			draft.cancel();
			return;
		}
		const direction = { ArrowUp: 1, ArrowDown: -1 }[event.key];
		if (!direction) return;
		event.preventDefault();
		const current = parseNumber(draft.text) ?? fallback ?? 0;
		const next = clamp(current + direction * step * (event.shiftKey ? 10 : 1));
		draft.cancel();
		onChange(Math.round(next * 100) / 100);
	};

	return (
		<label className={styles.number} data-disabled={disabled || undefined}>
			{mark !== undefined && (
				<span className={styles.mark} aria-hidden>
					{mark}
				</span>
			)}
			<input
				type="text"
				inputMode="decimal"
				autoComplete="off"
				aria-label={label}
				title={label}
				value={draft.text}
				placeholder={value.mixed ? 'Mixed' : fallback === undefined ? '' : String(fallback)}
				disabled={disabled}
				onChange={(event) => draft.type(event.target.value)}
				onFocus={(event) => event.currentTarget.select()}
				onBlur={draft.commit}
				onKeyDown={handleKey}
			/>
			{unit && (
				<span className={styles.unit} aria-hidden>
					{unit}
				</span>
			)}
		</label>
	);
}
