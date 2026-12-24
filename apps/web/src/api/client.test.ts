import type { ChartEvent } from '@chart/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RefusedChangeError } from '../editor/state/sync.ts';
import {
	ApiError,
	chartEvents,
	createTransport,
	exportSharedChart,
	getChart,
	listCharts,
	signIn,
} from './client.ts';
import { keepPageWhenSignedOut, SignInPromptStore } from './signedOut.ts';

const assign = vi.fn();
const fetchMock = vi.fn<typeof fetch>();

function answer(status: number, body: unknown, headers: Record<string, string> = {}): void {
	fetchMock.mockImplementation(async () => {
		const text = typeof body === 'string' ? body : JSON.stringify(body);
		return new Response(text, { status, headers });
	});
}

function answerError(status: number, code: string, message: string): void {
	answer(status, { error: { code, message } });
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
	return promise.then(
		() => null,
		(error: unknown) => error,
	);
}

beforeEach(() => {
	vi.stubGlobal('fetch', fetchMock);
	vi.stubGlobal(
		'window',
		Object.assign(new EventTarget(), {
			location: { pathname: '/charts/abc', search: '', hash: '', assign },
		}),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('errors', () => {
	it('keeps what the server said', async () => {
		answerError(404, 'CHART_NOT_FOUND', 'That chart is not here.');
		expect(await caught(getChart('abc'))).toMatchObject({
			code: 'CHART_NOT_FOUND',
			status: 404,
			userMessage: 'That chart is not here.',
		});
	});

	it('never shows what a proxy said', async () => {
		answer(502, '<html><h1>502 Bad Gateway</h1></html>');
		const error = (await caught(listCharts())) as ApiError;
		expect(error).toBeInstanceOf(ApiError);
		expect(error.code).toBe('UNREACHABLE');
		expect(error.userMessage).not.toContain('502');
	});

	it('explains a dropped connection', async () => {
		fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
		expect(await caught(listCharts())).toMatchObject({ code: 'UNREACHABLE', status: 0 });
	});

	it('refuses an answer that does not match the contract', async () => {
		answer(200, { charts: [{ id: 'abc' }] });
		expect(await caught(listCharts())).toMatchObject({ code: 'UNREADABLE_ANSWER' });
	});

	it('reads how long to wait', async () => {
		answer(429, { error: { code: 'TOO_MANY_REQUESTS', message: 'Wait' } }, { 'retry-after': '75' });
		expect(await caught(signIn({ password: 'x' }))).toMatchObject({ retryAfterInSeconds: 75 });
	});
});

describe('exporting', () => {
	it('gives back the file under the name it was sent with', async () => {
		answer(200, 'graph TD', {
			'content-disposition': 'attachment; filename="Caf_.mmd"; filename*=UTF-8\'\'Caf%C3%A9.mmd',
		});
		const { name, content } = await exportSharedChart('a/b', { format: 'mermaid' });
		expect(name).toBe('Café.mmd');
		expect(await content.text()).toBe('graph TD');
		expect(fetchMock).toHaveBeenCalledWith(
			'/api/shared/a%2Fb/export?format=mermaid',
			expect.anything(),
		);
	});

	it('says why there is no file', async () => {
		answerError(503, 'PICTURES_BUSY', 'Too many pictures are being drawn. Try again shortly.');
		expect(await caught(exportSharedChart('abc', { format: 'png' }))).toMatchObject({
			userMessage: 'Too many pictures are being drawn. Try again shortly.',
		});
	});
});

describe('being signed out', () => {
	it('goes to sign in and remembers where from', async () => {
		answerError(401, 'UNAUTHORISED', 'Sign in to continue.');
		await Promise.all([caught(listCharts()), caught(listCharts({ bin: true }))]);
		expect(assign.mock.calls).toEqual([['/sign-in?return=%2Fcharts%2Fabc']]);
	});

	it('stays on an open chart and asks for the password there', async () => {
		const release = keepPageWhenSignedOut();
		answerError(401, 'UNAUTHORISED', 'Sign in to continue.');
		await caught(getChart('abc'));
		expect(assign).not.toHaveBeenCalled();
		expect(SignInPromptStore.getState().needed).toBe(true);
		release();
		expect(SignInPromptStore.getState().needed).toBe(false);
	});

	it('does not mistake a wrong password for it', async () => {
		answerError(401, 'WRONG_PASSWORD', 'That password is not right.');
		expect(await caught(signIn({ password: 'x' }))).toMatchObject({ code: 'WRONG_PASSWORD' });
		expect(assign).not.toHaveBeenCalled();
	});
});

describe('createTransport', () => {
	const operations = [{ type: 'removeNode' as const, pageId: 'page', id: 'node' }];

	it('answers with the revision that holds the batch', async () => {
		answer(200, { revision: 8 });
		expect(await createTransport('abc').send('batch', operations)).toBe(8);
		expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
			batchId: 'batch',
			operations,
		});
	});

	it('tries again when a proxy or a chart in the bin was the reason', async () => {
		answer(404, '<html>Not found</html>');
		const fromProxy = await caught(createTransport('abc').send('batch', operations));
		answerError(409, 'CHART_IN_BIN', 'That chart is in the bin.');
		const fromBin = await caught(createTransport('abc').send('batch', operations));
		for (const error of [fromProxy, fromBin]) {
			expect(error).toBeInstanceOf(ApiError);
			expect(error).not.toBeInstanceOf(RefusedChangeError);
		}
	});

	it.each([400, 404, 409, 413, 422])('gives up on a change refused with %i', async (status) => {
		answerError(status, 'REFUSED', 'This chart is in the bin.');
		const error = await caught(createTransport('abc').send('batch', operations));
		expect(error).toBeInstanceOf(RefusedChangeError);
		expect(error).toMatchObject({ userMessage: 'This chart is in the bin.' });
	});

	it.each([401, 429, 500, 503])('lets the editor try again after %i', async (status) => {
		answerError(status, 'LATER', 'Not now.');
		const error = await caught(createTransport('abc').send('batch', operations));
		expect(error).toBeInstanceOf(ApiError);
	});

	it('lets the editor try again when nothing answered', async () => {
		fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
		const error = await caught(createTransport('abc').send('batch', operations));
		expect(error).not.toBeInstanceOf(RefusedChangeError);
	});
});

class FakeEventSource {
	static readonly OPEN = 1;
	static readonly CLOSED = 2;
	static opened: FakeEventSource[] = [];
	readyState = 0;
	onopen: () => void = () => {};
	onmessage: (message: { data: string }) => void = () => {};
	onerror: () => void = () => {};
	constructor(readonly url: string) {
		FakeEventSource.opened.push(this);
	}
	close(): void {
		this.readyState = FakeEventSource.CLOSED;
	}
	open(): void {
		this.readyState = FakeEventSource.OPEN;
		this.onopen();
	}
	fail(readyState: number): void {
		this.readyState = readyState;
		this.onerror();
	}
}

describe('chartEvents', () => {
	const events: ChartEvent[] = [];
	const connection: boolean[] = [];

	function listen(): () => void {
		return chartEvents(
			'abc',
			(event) => events.push(event),
			(connected) => connection.push(connected),
		);
	}

	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal('EventSource', FakeEventSource);
		FakeEventSource.opened = [];
		events.length = 0;
		connection.length = 0;
		answer(200, { signedIn: true, passwordSet: true });
	});

	it('opens a new connection when the browser has given up on the old one', async () => {
		const stop = listen();
		FakeEventSource.opened[0]?.open();
		FakeEventSource.opened[0]?.fail(FakeEventSource.CLOSED);
		await vi.advanceTimersByTimeAsync(600);
		FakeEventSource.opened[1]?.open();
		FakeEventSource.opened[1]?.onmessage({ data: '{"type":"ready","revision":4}' });
		expect(connection).toEqual([true, false, true]);
		expect(events).toEqual([{ type: 'ready', revision: 4 }]);
		stop();
	});

	it('leaves the browser to it while it is still trying', async () => {
		const stop = listen();
		FakeEventSource.opened[0]?.open();
		FakeEventSource.opened[0]?.fail(0);
		await vi.advanceTimersByTimeAsync(20_000);
		expect(FakeEventSource.opened).toHaveLength(1);
		expect(connection).toEqual([true, false]);
		stop();
	});

	it('starts again after something it cannot read, rather than miss a change', async () => {
		const stop = listen();
		FakeEventSource.opened[0]?.open();
		FakeEventSource.opened[0]?.onmessage({ data: '{"type":"from-the-future"}' });
		await vi.advanceTimersByTimeAsync(600);
		expect(events).toEqual([]);
		expect(FakeEventSource.opened).toHaveLength(2);
		stop();
	});

	it('asks for the password when the session has ended', async () => {
		const release = keepPageWhenSignedOut();
		const stop = listen();
		answer(200, { signedIn: false, passwordSet: true });
		FakeEventSource.opened[0]?.fail(FakeEventSource.CLOSED);
		await vi.advanceTimersByTimeAsync(10);
		expect(SignInPromptStore.getState().needed).toBe(true);
		stop();
		release();
	});

	it('stays quiet once stopped', async () => {
		const stop = listen();
		FakeEventSource.opened[0]?.fail(FakeEventSource.CLOSED);
		stop();
		await vi.advanceTimersByTimeAsync(60_000);
		window.dispatchEvent(new Event('online'));
		expect(FakeEventSource.opened).toHaveLength(1);
	});
});
