import { type InputHTMLAttributes, type ReactElement, type Ref, useId } from 'react';
import { classNames } from './classNames.ts';
import styles from './TextField.module.css';

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
	label: string;
	/** Keeps the label for screen readers only. */
	hideLabel?: boolean;
	hint?: string;
	error?: string | null;
	ref?: Ref<HTMLInputElement>;
}

export function TextField({
	label,
	hideLabel,
	hint,
	error,
	className,
	id,
	...rest
}: TextFieldProps): ReactElement {
	const ownId = useId();
	const inputId = id ?? ownId;
	const noteId = `${inputId}-note`;
	return (
		<div className={classNames(styles.field, className)}>
			<label htmlFor={inputId} className={hideLabel ? 'visually-hidden' : styles.label}>
				{label}
			</label>
			<input
				id={inputId}
				className={styles.input}
				aria-invalid={error ? true : undefined}
				aria-describedby={hint || error ? noteId : undefined}
				{...rest}
			/>
			{(error || hint) && (
				<p id={noteId} className={error ? styles.error : styles.hint}>
					{error || hint}
				</p>
			)}
		</div>
	);
}
