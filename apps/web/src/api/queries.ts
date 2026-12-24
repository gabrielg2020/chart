import type {
	AccessToken,
	AnswerConnectionRequest,
	AnswerConnectionResponse,
	ChangePasswordRequest,
	Chart,
	ChartSummary,
	Connection,
	ConnectionRequest,
	CreateAccessTokenRequest,
	CreateAccessTokenResponse,
	CreateChartRequest,
	ImportRequest,
	ImportResponse,
	SessionResponse,
	SharedChart,
	ShareResponse,
	SignedInSession,
	SignInRequest,
	UpdateChartRequest,
	Version,
	VersionDetail,
} from '@chart/contract';
import type { Id } from '@chart/diagram';
import {
	type QueryClient,
	type UseMutationResult,
	type UseQueryResult,
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';
import * as client from './client.ts';

export const QueryKeys = {
	session: ['session'],
	sessions: ['sessions'],
	charts: ['charts'],
	chartList: (bin: boolean) => ['charts', bin ? 'bin' : 'all'],
	chart: (id: Id) => ['chart', id],
	versions: (chartId: Id) => ['versions', chartId],
	version: (chartId: Id, versionId: Id) => ['versions', chartId, versionId],
	sharedChart: (token: string) => ['shared', token],
	tokens: ['tokens'],
	connections: ['connections'],
	connectionRequest: (id: Id) => ['connection-request', id],
} as const satisfies Record<string, unknown>;

/** Agents add and change charts while the dashboard is open. */
const chartListRefreshInMs = 15_000;

function replaceInLists(queryClient: QueryClient, id: Id, summary: ChartSummary | null): void {
	for (const bin of [false, true]) {
		queryClient.setQueryData<ChartSummary[]>(QueryKeys.chartList(bin), (charts) =>
			charts?.flatMap((chart) => (chart.id !== id ? [chart] : summary ? [summary] : [])),
		);
	}
}

// Charts

export function useCharts(options: { bin?: boolean } = {}): UseQueryResult<ChartSummary[]> {
	const bin = options.bin ?? false;
	return useQuery({
		queryKey: QueryKeys.chartList(bin),
		queryFn: ({ signal }) => client.listCharts({ bin }, signal),
		refetchInterval: chartListRefreshInMs,
	});
}

/**
 * The chart as it was when opened. The editor keeps itself up to date from there, so this never
 * fetches again behind its back, and never reuses an old copy the next time it is opened.
 */
export function useChart(id: Id): UseQueryResult<Chart> {
	return useQuery({
		queryKey: QueryKeys.chart(id),
		queryFn: ({ signal }) => client.getChart(id, signal),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 0,
	});
}

export function useCreateChart(): UseMutationResult<Chart, Error, CreateChartRequest> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (request) => client.createChart(request),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: QueryKeys.charts }),
	});
}

export function useUpdateChart(): UseMutationResult<
	ChartSummary,
	Error,
	{ id: Id; changes: UpdateChartRequest }
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, changes }) => client.updateChart(id, changes),
		onSuccess: (summary) => {
			replaceInLists(queryClient, summary.id, summary);
			queryClient.setQueryData<Chart>(
				QueryKeys.chart(summary.id),
				(chart) => chart && { ...chart, title: summary.title, folder: summary.folder },
			);
			void queryClient.invalidateQueries({ queryKey: QueryKeys.charts });
		},
	});
}

export function useDuplicateChart(): UseMutationResult<ChartSummary, Error, Id> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id) => client.duplicateChart(id),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: QueryKeys.charts }),
	});
}

/** One hook for each way a chart leaves the list it is in. */
function useLeaveList(leave: (id: Id) => Promise<void>): UseMutationResult<void, Error, Id> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: leave,
		onSuccess: (_, id) => {
			replaceInLists(queryClient, id, null);
			void queryClient.invalidateQueries({ queryKey: QueryKeys.charts });
		},
	});
}

export function useMoveToBin(): UseMutationResult<void, Error, Id> {
	return useLeaveList(client.moveToBin);
}

export function useRestoreFromBin(): UseMutationResult<void, Error, Id> {
	return useLeaveList(client.restoreFromBin);
}

export function useDeleteForever(): UseMutationResult<void, Error, Id> {
	return useLeaveList(client.deleteForever);
}

export function useImportChart(): UseMutationResult<ImportResponse, Error, ImportRequest> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (request) => client.importChart(request),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: QueryKeys.charts }),
	});
}

// Versions

export function useVersions(chartId: Id): UseQueryResult<Version[]> {
	return useQuery({
		queryKey: QueryKeys.versions(chartId),
		queryFn: ({ signal }) => client.listVersions(chartId, signal),
	});
}

/** Pass null while no version is being looked at. */
export function useVersion(chartId: Id, versionId: Id | null): UseQueryResult<VersionDetail> {
	return useQuery({
		queryKey: QueryKeys.version(chartId, versionId ?? ''),
		queryFn: ({ signal }) => client.getVersion(chartId, versionId ?? '', signal),
		enabled: versionId !== null,
		staleTime: Number.POSITIVE_INFINITY,
	});
}

export function useSaveVersion(chartId: Id): UseMutationResult<Version, Error, string> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (name) => client.saveVersion(chartId, { name }),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: QueryKeys.versions(chartId) }),
	});
}

// Sharing

export function useShareChart(): UseMutationResult<ShareResponse, Error, Id> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id) => client.shareChart(id),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: QueryKeys.charts }),
	});
}

export function useStopSharing(): UseMutationResult<void, Error, Id> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id) => client.stopSharing(id),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: QueryKeys.charts }),
	});
}

export function useSharedChart(token: string): UseQueryResult<SharedChart> {
	return useQuery({
		queryKey: QueryKeys.sharedChart(token),
		queryFn: ({ signal }) => client.getSharedChart(token, signal),
		staleTime: Number.POSITIVE_INFINITY,
	});
}

// Signing in

export function useSession(): UseQueryResult<SessionResponse> {
	return useQuery({
		queryKey: QueryKeys.session,
		queryFn: ({ signal }) => client.getSession(signal),
		// Someone is at the command line setting a password, and this page is waiting for it.
		refetchInterval: ({ state }) => (state.data?.passwordSet === false ? 3_000 : false),
	});
}

export function useSignIn(): UseMutationResult<void, Error, SignInRequest> {
	return useMutation({ mutationFn: (request) => client.signIn(request) });
}

export function useSignOut(): UseMutationResult<void, Error, void> {
	return useMutation({ mutationFn: () => client.signOut() });
}

export function useChangePassword(): UseMutationResult<void, Error, ChangePasswordRequest> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (request) => client.changePassword(request),
		onSuccess: () => {
			for (const queryKey of [QueryKeys.sessions, QueryKeys.tokens, QueryKeys.connections]) {
				void queryClient.invalidateQueries({ queryKey });
			}
		},
	});
}

export function useSessions(): UseQueryResult<SignedInSession[]> {
	return useQuery({
		queryKey: QueryKeys.sessions,
		queryFn: ({ signal }) => client.listSessions(signal),
	});
}

export function useRemoveSession(): UseMutationResult<void, Error, Id> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id) => client.removeSession(id),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: QueryKeys.sessions }),
	});
}

// Agents

export function useTokens(): UseQueryResult<AccessToken[]> {
	return useQuery({
		queryKey: QueryKeys.tokens,
		queryFn: ({ signal }) => client.listTokens(signal),
	});
}

export function useCreateToken(): UseMutationResult<
	CreateAccessTokenResponse,
	Error,
	CreateAccessTokenRequest
> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (request) => client.createToken(request),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: QueryKeys.tokens }),
	});
}

export function useRemoveToken(): UseMutationResult<void, Error, Id> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id) => client.removeToken(id),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: QueryKeys.tokens }),
	});
}

export function useConnections(): UseQueryResult<Connection[]> {
	return useQuery({
		queryKey: QueryKeys.connections,
		queryFn: ({ signal }) => client.listConnections(signal),
	});
}

export function useRemoveConnection(): UseMutationResult<void, Error, Id> {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id) => client.removeConnection(id),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: QueryKeys.connections }),
	});
}

export function useConnectionRequest(id: Id): UseQueryResult<ConnectionRequest> {
	return useQuery({
		queryKey: QueryKeys.connectionRequest(id),
		queryFn: ({ signal }) => client.getConnectionRequest(id, signal),
		staleTime: Number.POSITIVE_INFINITY,
	});
}

export function useAnswerConnectionRequest(
	id: Id,
): UseMutationResult<AnswerConnectionResponse, Error, AnswerConnectionRequest> {
	return useMutation({ mutationFn: (answer) => client.answerConnectionRequest(id, answer) });
}
