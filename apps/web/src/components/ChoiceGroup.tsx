import { type ReactElement, useId } from 'react';
import styles from './ChoiceGroup.module.css';

export interface Choice<Value extends string> {
	value: Value;
	label: string;
	hint?: string;
}

export interface ChoiceGroupProps<Value extends string> {
	label: string;
	hideLabel?: boolean;
	choices: Choice<Value>[];
	value: Value;
	onChange: (value: Value) => void;
}

/** One of a few choices, with room to explain each. `Segmented` suits short labels better. */
export function ChoiceGroup<Value extends string>({
	label,
	hideLabel,
	choices,
	value,
	onChange,
}: ChoiceGroupProps<Value>): ReactElement {
	const name = useId();
	return (
		<fieldset className={styles.group}>
			<legend className={hideLabel ? 'visually-hidden' : styles.legend}>{label}</legend>
			<div className={styles.list}>
				{choices.map(({ value: option, label: optionLabel, hint }) => (
					<label key={option} className={styles.choice}>
						<input
							type="radio"
							name={name}
							value={option}
							checked={option === value}
							aria-describedby={hint ? `${name}-${option}` : undefined}
							onChange={() => onChange(option)}
						/>
						<span className={styles.text}>
							<span>{optionLabel}</span>
							{hint && (
								<span id={`${name}-${option}`} className={styles.hint}>
									{hint}
								</span>
							)}
						</span>
					</label>
				))}
			</div>
		</fieldset>
	);
}
