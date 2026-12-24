/** The parts of a keyboard event that decide which shortcut it is. */
export interface KeyPress {
	key: string;
	code: string;
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
	altKey: boolean;
}

export const IsMac =
	typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.userAgent);

/** Keys whose character changes with Shift or with the keyboard's language, matched by position. */
const codesByKey: Record<string, string[]> = {
	'[': ['BracketLeft'],
	']': ['BracketRight'],
	'=': ['Equal', 'NumpadAdd'],
	'-': ['Minus', 'NumpadSubtract'],
	'0': ['Digit0', 'Numpad0'],
	'1': ['Digit1', 'Numpad1'],
	'2': ['Digit2', 'Numpad2'],
};

/** Holds Ctrl, or Cmd on a Mac. */
export function hasMod(event: Pick<KeyPress, 'ctrlKey' | 'metaKey'>): boolean {
	return IsMac ? event.metaKey : event.ctrlKey;
}

/** Whether a key press is a shortcut written like `Mod+Shift+G`, where Mod is Ctrl or Cmd. */
export function matchesShortcut(shortcut: string, event: KeyPress): boolean {
	const parts = shortcut.split('+');
	const key = parts.at(-1) as string;
	// `?` needs Shift on some keyboards and not on others.
	const shiftMatters = key !== '?';
	if (event.altKey !== parts.includes('Alt') || hasMod(event) !== parts.includes('Mod'))
		return false;
	if (shiftMatters && event.shiftKey !== parts.includes('Shift')) return false;
	// Alt turns letters into other characters on a Mac.
	if (event.altKey && !/^[a-z]$/i.test(event.key)) return event.code === `Key${key}`;
	return (
		codesByKey[key]?.includes(event.code) === true || event.key.toLowerCase() === key.toLowerCase()
	);
}

const macSymbols: Record<string, string> = { Mod: '⌘', Alt: '⌥', Shift: '⇧', Delete: '⌫' };

/** How a shortcut is shown in a menu or tooltip. */
export function formatShortcut(shortcut: string, mac: boolean = IsMac): string {
	const parts = shortcut.split('+');
	return mac
		? parts.map((part) => macSymbols[part] ?? part).join('')
		: parts.map((part) => (part === 'Mod' ? 'Ctrl' : part)).join('+');
}
