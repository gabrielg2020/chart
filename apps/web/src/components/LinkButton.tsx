import type { LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import buttonStyles from './Button.module.css';
import { classNames } from './classNames.ts';
import styles from './LinkButton.module.css';

export interface LinkButtonProps {
	to: string;
	children: ReactNode;
	variant?: 'primary' | 'secondary' | 'quiet';
	icon?: LucideIcon;
	className?: string | undefined;
}

/** Looks like a button and goes somewhere, so it can open in a new tab. */
export function LinkButton({
	to,
	children,
	variant = 'secondary',
	icon: Icon,
	className,
}: LinkButtonProps): ReactElement {
	return (
		<Link
			to={to}
			data-variant={variant}
			className={classNames(buttonStyles.button, buttonStyles[variant], styles.link, className)}
		>
			{Icon && <Icon size={16} aria-hidden />}
			{children}
		</Link>
	);
}
