const longestName = 100;

/** Control, formatting, private and unassigned characters, some of which can reverse or hide text. */
const unsafeCharacters = /[\p{C}\p{Zl}\p{Zp}]+/gu;

/** Makes a name an app chose for itself safe to show on the approval page. */
export function cleanName(name: string, fallback: string): string {
	const cleaned = name.normalize('NFC').replace(unsafeCharacters, ' ').replace(/\s+/g, ' ').trim();
	return [...cleaned].slice(0, longestName).join('').trim() || fallback;
}
