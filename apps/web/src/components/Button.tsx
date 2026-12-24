import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactElement, Ref } from 'react';
import styles from './Button.module.css';
import { classNames } from './classNames.ts';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
	icon?: LucideIcon;
	ref?: Ref<HTMLButtonElement>;
}

export function Button({
	variant = 'secondary',
	icon: Icon,
	className,
	children,
	type = 'button',
	...rest
}: ButtonProps): ReactElement {
	return (
		<button type={type} className={classNames(styles.button, styles[variant], className)} {...rest}>
			{Icon && <Icon size={16} aria-hidden />}
			{children}
		</button>
	);
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
	icon: LucideIcon;
	/** Read out by screen readers and shown as the tooltip. */
	label: string;
	/** Shown after the label in the tooltip, such as `Ctrl+Z`. */
	shortcut?: string;
	/** Set for a button that stays on, such as bold. */
	pressed?: boolean;
	ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
	icon: Icon,
	label,
	shortcut,
	pressed,
	className,
	type = 'button',
	...rest
}: IconButtonProps): ReactElement {
	return (
		<button
			type={type}
			className={classNames(styles.button, styles.quiet, styles.iconOnly, className)}
			aria-label={label}
			aria-pressed={pressed}
			title={shortcut ? `${label} (${shortcut})` : label}
			{...rest}
		>
			<Icon size={17} strokeWidth={1.8} aria-hidden />
		</button>
	);
}
