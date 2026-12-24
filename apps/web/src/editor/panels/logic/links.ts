import { LinkSchema } from '@chart/diagram';

/**
 * Turns what someone typed into a link, filling in the start they left out. Null clears it, and
 * undefined means it cannot be one.
 */
export function parseLink(typed: string): string | null | undefined {
	const text = typed.trim();
	if (text === '') return null;
	if (LinkSchema.safeParse(text).success) return text;
	if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(text)) return `mailto:${text}`;
	const withStart = `https://${text}`;
	const looksLikeHost = /^[\w-]+(\.[\w-]+)+([:/?#]\S*)?$/.test(text);
	return looksLikeHost && LinkSchema.safeParse(withStart).success ? withStart : undefined;
}
