import type { z } from 'zod';
import { errorFromResponse, unreachableError, unreadableAnswerError } from './ApiError.ts';
import { handleSignedOut } from './signedOut.ts';

export interface RequestOptions {
	method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
	body?: unknown;
	signal?: AbortSignal | undefined;
	/** For calls where a 401 means a wrong password rather than a lost session. */
	ignoreSignedOut?: boolean;
	/** Lets a save finish after the page has been closed. */
	keepAlive?: boolean;
}

/** Browsers refuse a keepalive request with a body over 64 KB. */
const keepAliveLimitInBytes = 60_000;

async function send(path: string, options: RequestOptions): Promise<Response> {
	const { method = 'GET', body, signal, ignoreSignedOut, keepAlive } = options;
	const init: RequestInit = { method, headers: { accept: 'application/json' } };
	if (signal) init.signal = signal;
	if (body !== undefined) {
		const json = JSON.stringify(body);
		init.body = json;
		init.headers = { accept: 'application/json', 'content-type': 'application/json' };
		if (keepAlive && new Blob([json]).size < keepAliveLimitInBytes) init.keepalive = true;
	}
	let response: Response;
	try {
		response = await fetch(path, init);
	} catch (error) {
		// React Query cancels calls it no longer needs, and has to see its own reason come back.
		if (signal?.aborted) throw error;
		throw unreachableError(error);
	}
	if (response.ok) return response;
	const error = await errorFromResponse(response);
	if (error.status === 401 && !ignoreSignedOut) handleSignedOut();
	throw error;
}

export async function requestJson<Schema extends z.ZodType>(
	path: string,
	schema: Schema,
	options: RequestOptions = {},
): Promise<z.output<Schema>> {
	const response = await send(path, options);
	let body: unknown;
	try {
		body = await response.json();
	} catch (error) {
		if (options.signal?.aborted) throw error;
		throw unreadableAnswerError(response.status, error);
	}
	const parsed = schema.safeParse(body);
	if (!parsed.success) throw unreadableAnswerError(response.status, parsed.error);
	return parsed.data;
}

/** For calls whose answer holds nothing of use. */
export async function requestDone(path: string, options: RequestOptions): Promise<void> {
	await send(path, options);
}

export interface DownloadedFile {
	name: string;
	content: Blob;
}

export async function requestFile(path: string): Promise<DownloadedFile> {
	const response = await send(path, {});
	const encodedName = /filename\*=UTF-8''([^;]+)/i.exec(
		response.headers.get('content-disposition') ?? '',
	)?.[1];
	try {
		return { name: decodeURIComponent(encodedName ?? 'chart'), content: await response.blob() };
	} catch (error) {
		throw unreachableError(error);
	}
}
