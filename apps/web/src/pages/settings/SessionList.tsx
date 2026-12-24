import type { ReactElement } from 'react';
import { userMessageFor } from '../../api/client.ts';
import { useRemoveSession, useSessions, useSignOut } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { TimeAgo } from '../../components/TimeAgo.tsx';
import { showToast } from '../../components/toasts.ts';
import { AccessList } from './AccessList.tsx';

function reportProblem(error: Error): void {
	showToast(userMessageFor(error), { tone: 'problem' });
}

export function SessionList(): ReactElement {
	const sessions = useSessions();
	const removeSession = useRemoveSession();
	const signOut = useSignOut();

	const leave = (): void =>
		signOut.mutate(undefined, {
			// A full page load, so nothing already fetched stays in memory.
			onSuccess: () => window.location.assign('/sign-in'),
			onError: reportProblem,
		});

	return (
		<AccessList
			query={sessions}
			empty="No devices are signed in."
			title={({ device }) => device}
			detail={(session) =>
				session.current ? (
					<>
						This device, signed in <TimeAgo time={session.createdAt} />
					</>
				) : (
					<>
						Last used <TimeAgo time={session.lastUsedAt} />
					</>
				)
			}
			action={(session) => (
				<Button
					variant="quiet"
					aria-label={`Sign out ${session.current ? 'this device' : session.device}`}
					disabled={removeSession.isPending || signOut.isPending}
					onClick={() =>
						session.current ? leave() : removeSession.mutate(session.id, { onError: reportProblem })
					}
				>
					Sign out
				</Button>
			)}
		/>
	);
}
