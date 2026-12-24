import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { ApiError } from './api/client.ts';
import { Toaster } from './components/Toaster.tsx';
import { ConnectPage } from './pages/connect/ConnectPage.tsx';
import { DashboardPage } from './pages/dashboard/DashboardPage.tsx';
import { ErrorBoundary } from './pages/ErrorBoundary.tsx';
import { EditorPage } from './pages/editor/EditorPage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { SettingsPage } from './pages/settings/SettingsPage.tsx';
import { SharedPage } from './pages/shared/SharedPage.tsx';
import { SignInAgainDialog } from './pages/sign-in/SignInAgainDialog.tsx';
import { SignInPage } from './pages/sign-in/SignInPage.tsx';

// Chart may run on the same machine or network, so the browser being offline proves nothing. Left to
// decide, it would hold requests back without a word.
const networkMode = 'always';

/** An answer of any kind means asking again will not help. */
function shouldRetry(failures: number, error: Error): boolean {
	return failures < 2 && error instanceof ApiError && error.code === 'UNREACHABLE';
}

const queryClient = new QueryClient({
	defaultOptions: {
		queries: { networkMode, retry: shouldRetry },
		mutations: { networkMode },
	},
});

export function App(): ReactElement {
	return (
		<ErrorBoundary>
			<QueryClientProvider client={queryClient}>
				<BrowserRouter>
					<Routes>
						<Route index element={<DashboardPage />} />
						<Route path="sign-in" element={<SignInPage />} />
						<Route path="charts/:id" element={<EditorPage />} />
						<Route path="settings" element={<SettingsPage />} />
						<Route path="connect/:requestId" element={<ConnectPage />} />
						<Route path="shared/:token" element={<SharedPage />} />
						<Route path="*" element={<NotFoundPage />} />
					</Routes>
				</BrowserRouter>
				<SignInAgainDialog />
				<Toaster />
			</QueryClientProvider>
		</ErrorBoundary>
	);
}
