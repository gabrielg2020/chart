import {
	type AccessToken,
	AccessTokenListResponseSchema,
	type AnswerConnectionRequest,
	type AnswerConnectionResponse,
	AnswerConnectionResponseSchema,
	type ApplyOperationsRequest,
	type ApplyOperationsResponse,
	ApplyOperationsResponseSchema,
	type ChangePasswordRequest,
	type Chart,
	type ChartEvent,
	ChartEventSchema,
	ChartListResponseSchema,
	ChartSchema,
	type ChartSummary,
	ChartSummarySchema,
	type Connection,
	ConnectionListResponseSchema,
	type ConnectionRequest,
	ConnectionRequestSchema,
	type CreateAccessTokenRequest,
	type CreateAccessTokenResponse,
	CreateAccessTokenResponseSchema,
	type CreateChartRequest,
	type CreateVersionRequest,
	type ExportQuery,
	type ImportRequest,
	type ImportResponse,
	ImportResponseSchema,
	type LayoutRequest,
	type LayoutResponse,
	LayoutResponseSchema,
	SessionListResponseSchema,
	type SessionResponse,
	SessionResponseSchema,
	type SharedChart,
	SharedChartSchema,
	type ShareResponse,
	ShareResponseSchema,
	type SignedInSession,
	type SignInRequest,
	type UpdateChartRequest,
	type Version,
	type VersionDetail,
	VersionDetailSchema,
	VersionListResponseSchema,
	VersionSchema,
} from '@chart/contract';
import type { Id, Theme } from '@chart/diagram';
import { type EditorTransport, RefusedChangeError } from '../editor/state/sync.ts';
import { ApiError } from './ApiError.ts';
import { type DownloadedFile, requestDone, requestFile, requestJson } from './request.ts';
import { handleSignedOut } from './signedOut.ts';

export { ApiError, userMessageFor } from './ApiError.ts';

function chartPath(id: Id): string {
	return `/api/charts/${encodeURIComponent(id)}`;
}

function withQuery(path: string, query: Record<string, string | number | undefined>): string {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(query)) {
		if (value !== undefined) search.set(key, String(value));
	}
	return search.size > 0 ? `${path}?${search}` : path;
}

// Signing in

export function getSession(signal?: AbortSignal): Promise<SessionResponse> {
	return requestJson('/api/auth/session', SessionResponseSchema, { signal });
}

export function signIn(request: SignInRequest): Promise<void> {
	return requestDone('/api/auth/sign-in', { method: 'POST', body: request, ignoreSignedOut: true });
}

export function signOut(): Promise<void> {
	return requestDone('/api/auth/sign-out', { method: 'POST', ignoreSignedOut: true });
}

export function changePassword(request: ChangePasswordRequest): Promise<void> {
	return requestDone('/api/auth/password', { method: 'POST', body: request });
}

export async function listSessions(signal?: AbortSignal): Promise<SignedInSession[]> {
	return (await requestJson('/api/auth/sessions', SessionListResponseSchema, { signal })).sessions;
}

export function removeSession(id: Id): Promise<void> {
	return requestDone(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Charts

export async function listCharts(
	options: { bin?: boolean } = {},
	signal?: AbortSignal,
): Promise<ChartSummary[]> {
	const path = withQuery('/api/charts', { bin: options.bin ? 'true' : undefined });
	return (await requestJson(path, ChartListResponseSchema, { signal })).charts;
}

export function getChart(id: Id, signal?: AbortSignal): Promise<Chart> {
	return requestJson(chartPath(id), ChartSchema, { signal });
}

export function createChart(request: CreateChartRequest = {}): Promise<Chart> {
	return requestJson('/api/charts', ChartSchema, { method: 'POST', body: request });
}

export function updateChart(id: Id, changes: UpdateChartRequest): Promise<ChartSummary> {
	return requestJson(chartPath(id), ChartSummarySchema, { method: 'PATCH', body: changes });
}

export function duplicateChart(id: Id): Promise<ChartSummary> {
	return requestJson(`${chartPath(id)}/duplicate`, ChartSummarySchema, { method: 'POST' });
}

export function moveToBin(id: Id): Promise<void> {
	return requestDone(chartPath(id), { method: 'DELETE' });
}

export function restoreFromBin(id: Id): Promise<void> {
	return requestDone(`${chartPath(id)}/restore`, { method: 'POST' });
}

/** Only works on a chart that is already in the bin. */
export function deleteForever(id: Id): Promise<void> {
	return requestDone(`${chartPath(id)}/forever`, { method: 'DELETE' });
}

export function applyOperations(
	id: Id,
	request: ApplyOperationsRequest,
	signal?: AbortSignal,
): Promise<ApplyOperationsResponse> {
	return requestJson(`${chartPath(id)}/operations`, ApplyOperationsResponseSchema, {
		method: 'POST',
		body: request,
		signal,
		keepAlive: true,
	});
}

export function importChart(request: ImportRequest): Promise<ImportResponse> {
	return requestJson('/api/import', ImportResponseSchema, { method: 'POST', body: request });
}

/** Arranges a page without storing anything. Apply the page it returns as one change. */
export function layoutPage(request: LayoutRequest, signal?: AbortSignal): Promise<LayoutResponse> {
	return requestJson('/api/layout', LayoutResponseSchema, {
		method: 'POST',
		body: request,
		signal,
	});
}

// Versions

export async function listVersions(id: Id, signal?: AbortSignal): Promise<Version[]> {
	return (await requestJson(`${chartPath(id)}/versions`, VersionListResponseSchema, { signal }))
		.versions;
}

export function getVersion(id: Id, versionId: Id, signal?: AbortSignal): Promise<VersionDetail> {
	const path = `${chartPath(id)}/versions/${encodeURIComponent(versionId)}`;
	return requestJson(path, VersionDetailSchema, { signal });
}

export function saveVersion(id: Id, request: CreateVersionRequest): Promise<Version> {
	return requestJson(`${chartPath(id)}/versions`, VersionSchema, { method: 'POST', body: request });
}

/** The open editor hears about the change through its live events, as it does for any other. */
// Sharing

/** Asking again for a chart that is already shared returns the same link. */
export function shareChart(id: Id): Promise<ShareResponse> {
	return requestJson(`${chartPath(id)}/share`, ShareResponseSchema, { method: 'POST' });
}

export function stopSharing(id: Id): Promise<void> {
	return requestDone(`${chartPath(id)}/share`, { method: 'DELETE' });
}

export function getSharedChart(token: string, signal?: AbortSignal): Promise<SharedChart> {
	return requestJson(`/api/shared/${encodeURIComponent(token)}`, SharedChartSchema, {
		signal,
		ignoreSignedOut: true,
	});
}

// Addresses the browser loads by itself

/** The revision changes the address, so a thumbnail can be cached until the chart changes. */
export function thumbnailAddress(chart: Pick<Chart, 'id' | 'revision'>, theme: Theme): string {
	return withQuery(`${chartPath(chart.id)}/thumbnail`, { theme, v: chart.revision });
}

export function exportChart(id: Id, query: ExportQuery): Promise<DownloadedFile> {
	return requestFile(withQuery(`${chartPath(id)}/export`, query as Record<string, string>));
}

export function exportSharedChart(token: string, query: ExportQuery): Promise<DownloadedFile> {
	const path = `/api/shared/${encodeURIComponent(token)}/export`;
	return requestFile(withQuery(path, query as Record<string, string>));
}

// Agents

export async function listTokens(signal?: AbortSignal): Promise<AccessToken[]> {
	return (await requestJson('/api/tokens', AccessTokenListResponseSchema, { signal })).tokens;
}

export function createToken(request: CreateAccessTokenRequest): Promise<CreateAccessTokenResponse> {
	return requestJson('/api/tokens', CreateAccessTokenResponseSchema, {
		method: 'POST',
		body: request,
	});
}

export function removeToken(id: Id): Promise<void> {
	return requestDone(`/api/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function listConnections(signal?: AbortSignal): Promise<Connection[]> {
	return (await requestJson('/api/connections', ConnectionListResponseSchema, { signal }))
		.connections;
}

export function removeConnection(id: Id): Promise<void> {
	return requestDone(`/api/connections/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function getConnectionRequest(id: Id, signal?: AbortSignal): Promise<ConnectionRequest> {
	const path = `/api/oauth/requests/${encodeURIComponent(id)}`;
	return requestJson(path, ConnectionRequestSchema, { signal });
}

export function answerConnectionRequest(
	id: Id,
	answer: AnswerConnectionRequest,
): Promise<AnswerConnectionResponse> {
	const path = `/api/oauth/requests/${encodeURIComponent(id)}`;
	return requestJson(path, AnswerConnectionResponseSchema, { method: 'POST', body: answer });
}

// The open editor

const refusedStatuses = new Set([400, 404, 409, 413, 422]);
/** A chart may come back out of the bin, and a proxy may say 404 while Chart is restarting. */
const passingCodes = new Set(['CHART_IN_BIN', 'UNEXPECTED_ANSWER']);

/** Whether Chart read the change and will give the same answer every time. */
function isRefusal(error: unknown): error is ApiError {
	if (!(error instanceof ApiError)) return false;
	return (
		error.status === 413 || (refusedStatuses.has(error.status) && !passingCodes.has(error.code))
	);
}

/** Long enough for the largest change on a slow line. One that hangs would hold up every later one. */
const longestWaitInMs = 60_000;

export function createTransport(chartId: Id): EditorTransport {
	return {
		async send(batchId, operations) {
			try {
				const signal = AbortSignal.timeout(longestWaitInMs);
				return (await applyOperations(chartId, { batchId, operations }, signal)).revision;
			} catch (error) {
				if (isRefusal(error)) throw new RefusedChangeError(error.message, error.userMessage);
				throw error;
			}
		},
		fetchChart: () => getChart(chartId, AbortSignal.timeout(longestWaitInMs)),
	};
}

const reconnectDelaysInMs = [500, 1_000, 2_000, 5_000, 10_000];

/**
 * Listens for changes to a chart until the returned function is called. A browser retries by itself
 * after a dropped connection but gives up after an error answer, such as one from a restarting
 * server, so this carries on from there.
 */
export function chartEvents(
	chartId: Id,
	onEvent: (event: ChartEvent) => void,
	onConnectionChange: (connected: boolean) => void,
): () => void {
	let source: EventSource | null = null;
	let failures = 0;
	let retryTimer: ReturnType<typeof setTimeout> | undefined;
	let connected: boolean | null = null;
	let stopped = false;

	const report = (next: boolean): void => {
		if (stopped || connected === next) return;
		connected = next;
		onConnectionChange(next);
	};

	const reconnectSoon = (): void => {
		source?.close();
		source = null;
		report(false);
		clearTimeout(retryTimer);
		const delay = reconnectDelaysInMs[Math.min(failures, reconnectDelaysInMs.length - 1)];
		failures += 1;
		retryTimer = setTimeout(connect, delay);
	};

	const checkStillSignedIn = async (): Promise<void> => {
		const session = await getSession().catch(() => null);
		if (!stopped && session && !session.signedIn) handleSignedOut();
	};

	function connect(): void {
		if (stopped) return;
		clearTimeout(retryTimer);
		source?.close();
		const opened = new EventSource(`${chartPath(chartId)}/events`);
		source = opened;
		opened.onopen = () => {
			failures = 0;
			report(true);
		};
		opened.onmessage = (message: MessageEvent<string>) => {
			const event = readEvent(message.data);
			// The first event of a new connection says which revision is current, so nothing is missed.
			if (event) onEvent(event);
			else reconnectSoon();
		};
		opened.onerror = () => {
			report(false);
			if (opened.readyState !== EventSource.CLOSED) return;
			reconnectSoon();
			void checkStillSignedIn();
		};
	}

	const connectNow = (): void => {
		if (source?.readyState !== EventSource.OPEN) connect();
	};
	window.addEventListener('online', connectNow);
	connect();

	return () => {
		stopped = true;
		clearTimeout(retryTimer);
		window.removeEventListener('online', connectNow);
		source?.close();
	};
}

function readEvent(data: string): ChartEvent | null {
	try {
		const parsed = ChartEventSchema.safeParse(JSON.parse(data));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}
