import type { Context } from 'hono';
import type { ExportedFile } from '../services/pictures.ts';
import { attachmentHeader } from '../utils/fileNames.ts';
import { SvgPolicy } from './headers.ts';

export function sendFile(c: Context, { body, contentType, fileName }: ExportedFile): Response {
	c.header('Content-Type', contentType);
	c.header('Content-Disposition', attachmentHeader(fileName));
	if (contentType.startsWith('image/svg')) {
		c.header('Content-Security-Policy', SvgPolicy);
	}
	return c.body(body as string | Uint8Array<ArrayBuffer>);
}
