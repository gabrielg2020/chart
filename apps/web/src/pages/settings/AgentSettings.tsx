import type { AccessToken, Connection } from '@chart/contract';
import { Plus } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import {
	useConnections,
	useRemoveConnection,
	useRemoveToken,
	useTokens,
} from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { CopyField } from '../../components/CopyField.tsx';
import { TimeAgo } from '../../components/TimeAgo.tsx';
import { describeAccess } from '../connect/accessChoices.ts';
import { AccessList } from './AccessList.tsx';
import styles from './AgentSettings.module.css';
import { agentAddress } from './agentCommands.ts';
import { NewTokenDialog } from './NewTokenDialog.tsx';

const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

function LastUsed({ time }: { time: string | null }): ReactElement {
	return time === null ? (
		<>never used</>
	) : (
		<>
			last used <TimeAgo time={time} />
		</>
	);
}

export function AgentSettings(): ReactElement {
	const tokens = useTokens();
	const connections = useConnections();
	const removeToken = useRemoveToken();
	const removeConnection = useRemoveConnection();
	const [creating, setCreating] = useState(false);
	const [endingToken, setEndingToken] = useState<AccessToken | null>(null);
	const [endingApp, setEndingApp] = useState<Connection | null>(null);
	const isLocal = localHosts.has(window.location.hostname);

	return (
		<div className={styles.agents}>
			<p>
				Agents read and draw the same charts you do, over MCP. What they change shows up live,
				marked with their name.
			</p>

			<div className={styles.part}>
				<div className={styles.partHeader}>
					<h3>Claude Code and other tools</h3>
					<Button icon={Plus} onClick={() => setCreating(true)}>
						New token
					</Button>
				</div>
				<p className={styles.note}>
					Each token comes with the command to run. Make one for each place you use it, so you can
					remove one without disturbing the rest.
				</p>
				<AccessList
					query={tokens}
					empty="No tokens yet."
					title={({ name }) => name}
					detail={(token) => (
						<>
							{describeAccess(token.scope)}, ends in {token.hint},{' '}
							<LastUsed time={token.lastUsedAt} />
						</>
					)}
					action={(token) => (
						<Button
							variant="quiet"
							aria-label={`Remove token ${token.name}`}
							onClick={() => setEndingToken(token)}
						>
							Remove
						</Button>
					)}
				/>
			</div>

			<div className={styles.part}>
				<h3>Claude on the web</h3>
				<p className={styles.note}>
					In Claude, open Customize, then Connectors, and add a custom connector with this address.
					Claude then brings you back here to approve it.
				</p>
				<CopyField
					label="Connector address"
					hideLabel
					value={agentAddress(window.location.origin)}
					{...(isLocal
						? {
								hint: 'This address only works on this computer. Claude can reach Chart once it is hosted.',
							}
						: {})}
				/>
				<AccessList
					query={connections}
					empty="No apps are connected."
					title={({ appName }) => appName}
					detail={(app) => (
						<>
							{describeAccess(app.scope)}, <LastUsed time={app.lastUsedAt} />
						</>
					)}
					action={(app) => (
						<Button
							variant="quiet"
							aria-label={`Disconnect ${app.appName}`}
							onClick={() => setEndingApp(app)}
						>
							Disconnect
						</Button>
					)}
				/>
			</div>

			{creating && <NewTokenDialog onClose={() => setCreating(false)} />}
			{endingToken && (
				<ConfirmDialog
					title="Remove this token?"
					confirmLabel="Remove token"
					onConfirm={() => removeToken.mutateAsync(endingToken.id)}
					onClose={() => setEndingToken(null)}
				>
					<p>
						Anything using <strong>{endingToken.name}</strong> loses access straight away. What it
						drew stays.
					</p>
				</ConfirmDialog>
			)}
			{endingApp && (
				<ConfirmDialog
					title="Disconnect this app?"
					confirmLabel="Disconnect"
					onConfirm={() => removeConnection.mutateAsync(endingApp.id)}
					onClose={() => setEndingApp(null)}
				>
					<p>
						<strong>{endingApp.appName}</strong> loses access straight away. You can connect it
						again from the app.
					</p>
				</ConfirmDialog>
			)}
		</div>
	);
}
