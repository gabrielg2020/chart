import type { Version } from '@chart/contract';
import { type FormEvent, type ReactElement, useMemo, useRef, useState } from 'react';
import { saveVersion, userMessageFor } from '../../../api/client.ts';
import { useSaveVersion, useVersion, useVersions } from '../../../api/queries.ts';
import { Button } from '../../../components/Button.tsx';
import { Dialog } from '../../../components/Dialog.tsx';
import { TextField } from '../../../components/TextField.tsx';
import { TimeAgo } from '../../../components/TimeAgo.tsx';
import { showToast } from '../../../components/toasts.ts';
import { useTheme } from '../../../theme/theme.ts';
import { useEditor, useEditorStores } from '../../state/EditorContext.ts';
import { countOf } from '../logic/counts.ts';
import { describeActor, describeVersion } from '../logic/describeVersion.ts';
import { whenSaved } from '../logic/whenSaved.ts';
import { closeOverlay } from '../panelStore.ts';
import styles from './dialogs.module.css';
import { PagePicture } from './PagePicture.tsx';

const restoredName = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** Every saved version, with a picture of the chosen one and a way back to it. */
export function VersionHistory(): ReactElement {
	const chartId = useEditor((state) => state.chartId);
	const agent = useEditor((state) => state.agentActivity?.actor);
	const versions = useVersions(chartId);
	/** Null for the chart as it is now, at the top of the list. */
	const [chosenId, setChosenId] = useState<string | null>(null);
	const list = useMemo(
		() =>
			(versions.data ?? []).map((version, index, all) => ({
				version,
				name: describeVersion(version, all[index - 1], agent),
			})),
		[versions.data, agent],
	);
	const chosen = list.find(({ version }) => version.id === chosenId)?.version;
	const restore = useRestore(chosen);

	return (
		<Dialog
			title="Version history"
			size="large"
			onClose={closeOverlay}
			actions={
				<Button variant="primary" disabled={!restore.isReady} onClick={() => void restore.run()}>
					Restore this version
				</Button>
			}
		>
			<div className={styles.versions}>
				<div className={styles.versionList}>
					<SaveVersion chartId={chartId} />
					{versions.error && (
						<p role="alert" className={styles.problem}>
							{userMessageFor(versions.error)}
						</p>
					)}
					<ul aria-label="Versions" aria-busy={versions.isPending}>
						<li>
							<button
								type="button"
								data-autofocus
								aria-pressed={chosen === undefined}
								onClick={() => setChosenId(null)}
							>
								<span className={styles.versionName}>Now</span>
							</button>
						</li>
						{list.map(({ version, name }) => (
							<VersionItem
								key={version.id}
								version={version}
								name={name}
								isChosen={version === chosen}
								onChoose={() => setChosenId(version.id)}
							/>
						))}
					</ul>
					{versions.data?.length === 0 && (
						<p className={styles.soft}>
							Versions are saved every 20 minutes while you work, and before an agent edits.
						</p>
					)}
				</div>
				<VersionPreview chartId={chartId} version={chosen} />
			</div>
		</Dialog>
	);
}

/**
 * Restoring is an ordinary change made here, so undo takes it back. The chart as it was is saved
 * under a name first, which still works after the page has been closed.
 */
function useRestore(version: Version | undefined): { isReady: boolean; run: () => Promise<void> } {
	const { editor } = useEditorStores();
	const { chartId } = editor.getState();
	const detail = useVersion(chartId, version?.id ?? null);
	const isBusy = useRef(false);

	const run = async (): Promise<void> => {
		// Disabling the button meanwhile would drop the focus out of the dialog.
		if (!detail.data || !version || isBusy.current) return;
		const { document } = detail.data;
		isBusy.current = true;
		try {
			await whenSaved(editor);
			const when = restoredName.format(new Date(version.createdAt));
			await saveVersion(chartId, { name: `Before going back to ${when}` });
			editor.actions.changeDocument(() => document);
			closeOverlay();
			showToast('Went back to the older version. Undo returns to the newer one.');
		} catch (error) {
			showToast(userMessageFor(error), { tone: 'problem' });
			isBusy.current = false;
		}
	};
	return { isReady: version !== undefined && detail.data !== undefined, run };
}

function SaveVersion({ chartId }: { chartId: string }): ReactElement {
	const { editor } = useEditorStores();
	const save = useSaveVersion(chartId);
	const [name, setName] = useState('');
	const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
		event.preventDefault();
		const form = event.currentTarget;
		if (name.trim() === '') return;
		await whenSaved(editor);
		save.mutate(name.trim(), {
			onSuccess: () => {
				setName('');
				// Save is about to be disabled, which would drop the focus out of the dialog.
				form.querySelector('input')?.focus();
			},
		});
	};
	return (
		<form className={styles.saveVersion} onSubmit={(event) => void submit(event)}>
			<TextField
				label="Name for a new version"
				hideLabel
				placeholder="Name this version"
				maxLength={100}
				error={save.error ? userMessageFor(save.error) : null}
				value={name}
				onChange={(event) => setName(event.target.value)}
			/>
			<Button type="submit" disabled={name.trim() === '' || save.isPending}>
				Save
			</Button>
		</form>
	);
}

interface VersionItemProps {
	version: Version;
	name: string;
	isChosen: boolean;
	onChoose: () => void;
}

function VersionItem({ version, name, isChosen, onChoose }: VersionItemProps): ReactElement {
	return (
		<li>
			<button type="button" aria-pressed={isChosen} onClick={onChoose}>
				<span className={styles.versionName}>{name}</span>
				<span className={styles.versionFacts}>
					<TimeAgo time={version.createdAt} />, {countOf(version.nodeCount, 'shape')}
				</span>
				<span className={styles.actor} data-kind={version.actor.kind}>
					{describeActor(version.actor)}
				</span>
			</button>
		</li>
	);
}

interface VersionPreviewProps {
	chartId: string;
	version: Version | undefined;
}

function VersionPreview({ chartId, version }: VersionPreviewProps): ReactElement {
	const { theme } = useTheme();
	const detail = useVersion(chartId, version?.id ?? null);
	const current = useEditor((state) => state.document);
	const openPageId = useEditor((state) => state.pageId);
	const [pageId, setPageId] = useState(openPageId);
	const pages = version ? detail.data?.document.pages : current.pages;
	const page = pages?.find((other) => other.id === pageId) ?? pages?.[0];

	return (
		<div className={styles.versionPreview}>
			{page ? (
				<PagePicture page={page} theme={theme} />
			) : (
				<p className={styles.soft} role="status">
					{detail.error ? userMessageFor(detail.error) : 'Fetching this version'}
				</p>
			)}
			{pages && pages.length > 1 && (
				<select
					aria-label="Page"
					value={page?.id}
					onChange={(event) => setPageId(event.target.value)}
				>
					{pages.map((other) => (
						<option key={other.id} value={other.id}>
							{other.name}
						</option>
					))}
				</select>
			)}
		</div>
	);
}
