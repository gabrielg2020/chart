import {
	type ReactElement,
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import { createPortal } from 'react-dom';
import styles from './Popover.module.css';

/** Any rectangle in window coordinates, such as the one `getBoundingClientRect` gives. */
export interface PopoverAnchor {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

export interface PopoverProps {
	anchor: PopoverAnchor;
	/** The button that opened it, so pressing that again closes it rather than reopening it. */
	opener?: HTMLElement | null;
	/** `beside` opens to the left of the anchor, for controls along the right of the window. */
	placement?: 'below' | 'beside';
	align?: 'start' | 'end';
	label: string;
	onClose: () => void;
	children: ReactNode;
}

const margin = 8;
const gap = 6;

function placeAt(
	anchor: PopoverAnchor,
	size: { width: number; height: number },
	placement: 'below' | 'beside',
	align: 'start' | 'end',
): { left: number; top: number } {
	let left = align === 'end' ? anchor.right - size.width : anchor.left;
	let top = anchor.bottom + gap;
	if (placement === 'beside' && anchor.left - gap - size.width >= margin) {
		left = anchor.left - gap - size.width;
		top = anchor.top;
	} else if (top + size.height > window.innerHeight - margin && anchor.top - gap > size.height) {
		top = anchor.top - gap - size.height;
	}
	return {
		left: Math.max(margin, Math.min(left, window.innerWidth - size.width - margin)),
		top: Math.max(margin, Math.min(top, window.innerHeight - size.height - margin)),
	};
}

/** Open for as long as it is rendered. For small forms; a list of actions is a `Menu`. */
export function Popover({
	anchor,
	opener,
	placement = 'below',
	align = 'start',
	label,
	onClose,
	children,
}: PopoverProps): ReactElement {
	const popover = useRef<HTMLDivElement>(null);
	const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
	const { left, right, top, bottom } = anchor;

	const reposition = useCallback((): void => {
		const element = popover.current;
		if (!element) return;
		const size = { width: element.offsetWidth, height: element.offsetHeight };
		setPosition(placeAt({ left, right, top, bottom }, size, placement, align));
	}, [left, right, top, bottom, placement, align]);

	useLayoutEffect(() => {
		reposition();
		const observer = new ResizeObserver(reposition);
		if (popover.current) observer.observe(popover.current);
		window.addEventListener('resize', reposition);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', reposition);
		};
	}, [reposition]);

	useEffect(() => {
		const before = document.activeElement;
		const element = popover.current;
		const first =
			element?.querySelector<HTMLElement>('[data-autofocus]') ??
			element?.querySelector<HTMLElement>(
				'button:not(:disabled), input, select, textarea, a[href]',
			);
		(first ?? element)?.focus();
		return () => {
			const lostFocus = !document.activeElement || document.activeElement === document.body;
			const stillInside = element?.contains(document.activeElement);
			if ((lostFocus || stillInside) && before instanceof HTMLElement && before.isConnected) {
				before.focus();
			}
		};
	}, []);

	useEffect(() => {
		const close = (event: PointerEvent): void => {
			const target = event.target as Node;
			if (popover.current?.contains(target) || opener?.contains(target)) return;
			onClose();
		};
		window.addEventListener('pointerdown', close, true);
		return () => window.removeEventListener('pointerdown', close, true);
	}, [onClose, opener]);

	return createPortal(
		<div
			ref={popover}
			role="dialog"
			aria-label={label}
			tabIndex={-1}
			className={styles.popover}
			style={position ?? { left: 0, top: 0, opacity: 0 }}
			onKeyDown={(event) => {
				event.stopPropagation();
				if (event.key !== 'Escape') return;
				event.preventDefault();
				onClose();
			}}
		>
			{children}
		</div>,
		document.body,
	);
}

export interface PopoverButtonProps {
	label: string;
	placement?: PopoverProps['placement'];
	align?: PopoverProps['align'];
	content: (close: () => void) => ReactNode;
	/** Draws the button. Spread `props` onto it. */
	children: (
		props: {
			onClick: (event: { currentTarget: HTMLElement }) => void;
			'aria-haspopup': 'dialog';
			'aria-expanded': boolean;
		},
		open: boolean,
	) => ReactNode;
}

export function PopoverButton({
	label,
	placement,
	align,
	content,
	children,
}: PopoverButtonProps): ReactElement {
	const [opened, setOpened] = useState<{ anchor: PopoverAnchor; opener: HTMLElement } | null>(null);
	const close = useCallback((): void => setOpened(null), []);
	return (
		<>
			{children(
				{
					'aria-haspopup': 'dialog',
					'aria-expanded': opened !== null,
					onClick: ({ currentTarget }) =>
						setOpened(
							opened
								? null
								: { anchor: currentTarget.getBoundingClientRect(), opener: currentTarget },
						),
				},
				opened !== null,
			)}
			{opened && (
				<Popover
					{...opened}
					label={label}
					{...(placement ? { placement } : {})}
					{...(align ? { align } : {})}
					onClose={close}
				>
					{content(close)}
				</Popover>
			)}
		</>
	);
}
