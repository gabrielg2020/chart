/** Refused by Windows, or with a meaning of their own in a path or a header. */
const awkward = /[\p{Cc}\p{Cf}/\\:*?"<>|]+/gu;
const longestName = 120;

export function toFileName(title: string, extension: string): string {
	const name = title
		.replace(awkward, ' ')
		.replace(/\s+/g, ' ')
		.replace(/^[. ]+|[. ]+$/g, '');
	const shortened = [...name].slice(0, longestName).join('').trimEnd();
	return `${shortened || 'chart'}.${extension}`;
}

/** Names the file twice: plainly for anything old, and in full for every browser of today. */
export function attachmentHeader(fileName: string): string {
	const plain = fileName
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.replace(/[^\x20-\x7e]/g, '_')
		.replace(/["\\%]/g, '_');
	const full = encodeURIComponent(fileName).replace(
		/['()*]/g,
		(character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
	);
	return `attachment; filename="${plain}"; filename*=UTF-8''${full}`;
}
