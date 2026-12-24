import type { AccessScope, ConnectionRequest } from '@chart/contract';
import { type ReactElement, useState } from 'react';
import { useParams } from 'react-router';
import { ApiError, userMessageFor } from '../../api/client.ts';
import { useAnswerConnectionRequest, useConnectionRequest } from '../../api/queries.ts';
import { isSafeAppAddress } from '../../api/returnAddress.ts';
import { Button } from '../../components/Button.tsx';
import { ChoiceGroup } from '../../components/ChoiceGroup.tsx';
import { LinkButton } from '../../components/LinkButton.tsx';
import { PageMessage } from '../../components/PageMessage.tsx';
import { usePageTitle } from '../usePageTitle.ts';
import { AccessChoices } from './accessChoices.ts';
import styles from './ConnectPage.module.css';

const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

function isGone(error: unknown): boolean {
	return error instanceof ApiError && [400, 404, 409, 410].includes(error.status);
}

export function ConnectPage(): ReactElement {
	const { requestId = '' } = useParams();
	const request = useConnectionRequest(requestId);
	usePageTitle(request.data ? `Connect ${request.data.appName}` : 'Connect an app');

	if (request.data) return <Approval request={request.data} />;
	if (request.isPending) return <main aria-busy="true" />;
	if (isGone(request.error)) return <RequestGone />;
	return (
		<main>
			<PageMessage
				wholePage
				title="The request did not load"
				actions={
					<Button variant="primary" onClick={() => void request.refetch()}>
						Try again
					</Button>
				}
			>
				<p>{userMessageFor(request.error)}</p>
			</PageMessage>
		</main>
	);
}

function RequestGone(): ReactElement {
	return (
		<main>
			<PageMessage
				wholePage
				title="This request has expired"
				actions={<LinkButton to="/">Go to your charts</LinkButton>}
			>
				<p>
					Requests to connect only last a few minutes and can be answered once. Go back to the app
					and connect again to get a new one. Nothing has been given access.
				</p>
			</PageMessage>
		</main>
	);
}

function Approval({ request }: { request: ConnectionRequest }): ReactElement {
	const { appName, returnsTo, requestedScope } = request;
	const [scope, setScope] = useState<AccessScope>(requestedScope);
	const [answered, setAnswered] = useState<'allow' | 'deny' | null>(null);
	const answer = useAnswerConnectionRequest(request.id);

	const send = (decision: 'allow' | 'deny'): void => {
		answer.mutate(decision === 'allow' ? { decision, scope } : { decision }, {
			onSuccess: ({ redirectTo }) => {
				setAnswered(decision);
				if (isSafeAppAddress(redirectTo)) window.location.assign(redirectTo);
			},
		});
	};

	if (answered) {
		return (
			<main>
				<PageMessage
					wholePage
					title={answered === 'allow' ? `${appName} is connected` : 'Access denied'}
					actions={<LinkButton to="/">Go to your charts</LinkButton>}
				>
					<p>
						{answered === 'allow'
							? 'Go back to the app to carry on. You can remove its access in settings.'
							: `${appName} was not given access to anything.`}
					</p>
				</PageMessage>
			</main>
		);
	}
	if (isGone(answer.error)) return <RequestGone />;

	return (
		<main className={styles.page}>
			<div className={styles.content}>
				<h1>Connect {appName} to your charts?</h1>
				<dl className={styles.facts}>
					<dt>App</dt>
					<dd>{appName}</dd>
					<dt>Returns to</dt>
					<dd>
						<strong>{returnsTo}</strong>
						{localHost.test(returnsTo) && ', an app on this computer'}
					</dd>
				</dl>
				<p className={styles.note}>
					Apps choose their own names. If you do not recognise where it returns to, or did not just
					start this yourself, choose Deny.
				</p>
				{requestedScope === 'write' ? (
					<ChoiceGroup
						label="What it can do"
						choices={AccessChoices}
						value={scope}
						onChange={setScope}
					/>
				) : (
					<p>
						It asked to look at your charts and export them. It will not be able to change them.
					</p>
				)}
				{answer.isError && (
					<p role="alert" className={styles.problem}>
						{userMessageFor(answer.error)}
					</p>
				)}
				<div className={styles.actions}>
					<Button disabled={answer.isPending} onClick={() => send('deny')}>
						Deny
					</Button>
					<Button disabled={answer.isPending} onClick={() => send('allow')}>
						Allow
					</Button>
				</div>
			</div>
		</main>
	);
}
