import { Check, type LucideIcon } from 'lucide-react';
import {
	type KeyboardEvent,
	type ReactElement,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import { createPortal } from 'react-dom';
import styles from './Menu.module.css';
import { nextMenuIndex } from './menuKeys.ts';

export type MenuItem =
	| {
			label: string;
			onSelect: () => void;
			icon?: LucideIcon;
			shortcut?: string;
			disabled?: boolean;
			danger?: boolean;
			/** Set for an item that is one of several choices. */
			checked?: boolean;
	  }
	| 'divider';

export interface MenuProps {
	/** Corner to open from, in window coordinates. */
	at: { x: number; y: number };
	/** Which edge of the menu sits at `at.x`. */
	align?: 'start' | 'end';
	/** `up` puts the bottom of the menu at `at.y`, for bars along the bottom of the window. */
	opens?: 'down' | 'up';
	items: MenuItem[];
	label: string;
	onClose: () => void;
}

const margin = 8;

/** Open for as long as it is rendered. Used for both dropdowns and right-click menus. */
export function Menu({
	at,
	align = 'start',
	opens = 'down',
	items,
	label,
	onClose,
}: MenuProps): ReactElement {
	const menu = useRef<HTMLDivElement>(null);
	const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

	useLayoutEffect(() => {
		const size = menu.current?.getBoundingClientRect();
		if (!size) return;
		const left = align === 'end' ? at.x - size.width : at.x;
		const top = opens === 'up' ? at.y - size.height : at.y;
		setPosition({
			left: Math.max(margin, Math.min(left, window.innerWidth - size.width - margin)),
			top: Math.max(margin, Math.min(top, window.innerHeight - size.height - margin)),
		});
	}, [at.x, at.y, align, opens]);

	// Gives focus back before a dialog that one of the items opens, so that remembers the opener too.
	useLayoutEffect(() => {
		const opener = document.activeElement;
		menu.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
		return () => {
			if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
		};
	}, []);

	useEffect(() => {
		const close = (event: PointerEvent): void => {
			if (!menu.current?.contains(event.target as Node)) onClose();
		};
		window.addEventListener('pointerdown', close, true);
		return () => window.removeEventListener('pointerdown', close, true);
	}, [onClose]);

	const handleKey = (event: KeyboardEvent): void => {
		event.stopPropagation();
		if (event.key === 'Escape' || event.key === 'Tab') {
			event.preventDefault();
			onClose();
			return;
		}
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const buttons = [
			...(menu.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []),
		];
		const next = nextMenuIndex(
			buttons.map((button) => button.textContent),
			buttons.indexOf(document.activeElement as HTMLElement),
			event.key,
		);
		if (next === null) return;
		event.preventDefault();
		buttons[next]?.focus();
	};

	return createPortal(
		<div
			ref={menu}
			role="menu"
			tabIndex={-1}
			aria-label={label}
			className={styles.menu}
			style={position ?? { left: 0, top: 0, opacity: 0 }}
			onKeyDown={handleKey}
		>
			{items.map((item, index) =>
				item === 'divider' ? (
					// biome-ignore lint/suspicious/noArrayIndexKey: dividers have nothing else to tell them apart
					<hr key={`divider-${index}`} className={styles.divider} />
				) : (
					<button
						key={item.label}
						type="button"
						role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
						{...(item.checked === undefined ? {} : { 'aria-checked': item.checked })}
						className={item.danger ? `${styles.item} ${styles.danger}` : styles.item}
						disabled={item.disabled}
						onClick={() => {
							onClose();
							item.onSelect();
						}}
					>
						<span className={styles.icon}>
							{item.checked ? (
								<Check size={15} aria-hidden />
							) : (
								item.icon && <item.icon size={15} aria-hidden />
							)}
						</span>
						<span className={styles.label}>{item.label}</span>
						{item.shortcut && <kbd className={styles.shortcut}>{item.shortcut}</kbd>}
					</button>
				),
			)}
		</div>,
		document.body,
	);
}

export interface MenuButtonProps {
	items: MenuItem[];
	label: string;
	align?: 'start' | 'end';
	opens?: 'down' | 'up';
	/** Draws the button. Spread `props` onto it. */
	children: (
		props: {
			onClick: (event: { currentTarget: HTMLElement }) => void;
			'aria-haspopup': 'menu';
			'aria-expanded': boolean;
		},
		open: boolean,
	) => ReactNode;
}

export function MenuButton({
	items,
	label,
	align = 'start',
	opens = 'down',
	children,
}: MenuButtonProps): ReactElement {
	const [at, setAt] = useState<{ x: number; y: number } | null>(null);
	return (
		<>
			{children(
				{
					'aria-haspopup': 'menu',
					'aria-expanded': at !== null,
					onClick: ({ currentTarget }) => {
						const rect = currentTarget.getBoundingClientRect();
						setAt({
							x: align === 'end' ? rect.right : rect.left,
							y: opens === 'up' ? rect.top - 4 : rect.bottom + 4,
						});
					},
				},
				at !== null,
			)}
			{at && (
				<Menu
					at={at}
					align={align}
					opens={opens}
					items={items}
					label={label}
					onClose={() => setAt(null)}
				/>
			)}
		</>
	);
}
