import type { LucideIcon } from 'lucide-react';
import { type KeyboardEvent, type ReactElement, type ReactNode, useRef } from 'react';
import { classNames } from './classNames.ts';
import styles from './Segmented.module.css';

export interface SegmentedOption<Value extends string> {
	value: Value;
	label: string;
	/** Shown instead of the label, which becomes the tooltip. */
	icon?: LucideIcon;
	/** Same, for something that is not an icon. */
	picture?: ReactNode;
}

export interface SegmentedProps<Value extends string> {
	label: string;
	options: readonly SegmentedOption<Value>[];
	/** Null when nothing is chosen, or when several things differ. */
	value: Value | null;
	onChange: (value: Value) => void;
	className?: string | undefined;
}

/** A few choices side by side, one of them on. Arrow keys move between them. */
export function Segmented<Value extends string>({
	label,
	options,
	value,
	onChange,
	className,
}: SegmentedProps<Value>): ReactElement {
	const group = useRef<HTMLDivElement>(null);
	const chosen = options.findIndex((option) => option.value === value);

	const handleKey = (event: KeyboardEvent): void => {
		const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
		if (!step) return;
		event.preventDefault();
		event.stopPropagation();
		const buttons = [...(group.current?.querySelectorAll('button') ?? [])];
		const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
		const next = (from + step + options.length) % options.length;
		buttons[next]?.focus();
		const option = options[next];
		if (option) onChange(option.value);
	};

	return (
		<div
			ref={group}
			role="radiogroup"
			aria-label={label}
			className={classNames(styles.group, className)}
			onKeyDown={handleKey}
		>
			{options.map((option, index) => {
				const { icon: Icon, picture, label: name } = option;
				const hidden = Boolean(Icon || picture);
				return (
					// biome-ignore lint/a11y/useSemanticElements: a radio input cannot hold a picture
					<button
						key={option.value}
						type="button"
						role="radio"
						aria-checked={index === chosen}
						aria-label={hidden ? name : undefined}
						title={hidden ? name : undefined}
						tabIndex={index === Math.max(0, chosen) ? 0 : -1}
						className={styles.option}
						onClick={() => onChange(option.value)}
					>
						{Icon ? <Icon size={16} strokeWidth={1.8} aria-hidden /> : (picture ?? name)}
					</button>
				);
			})}
		</div>
	);
}
