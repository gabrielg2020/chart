import { FileUp } from 'lucide-react';
import { type ReactElement, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/Button.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import styles from './ImportDialog.module.css';
import { ImportFileTypes } from './importSources.ts';
import type { ImportOutcome, ImportState, Imports } from './useImports.ts';

export function ImportDialog({ imports }: { imports: Imports }): ReactElement | null {
	const { state, close } = imports;
	switch (state.step) {
		case 'closed':
			return null;
		case 'choosing':
			return <ChooseImport state={state} imports={imports} />;
		case 'working':
			return (
				<Dialog title="Importing" onClose={close}>
					<p role="status" className={styles.name}>
						Reading {state.name}
					</p>
				</Dialog>
			);
		case 'finished':
			return <ImportResults outcomes={state.outcomes} onClose={close} />;
	}
}

function ChooseImport({
	state,
	imports,
}: {
	state: Extract<ImportState, { step: 'choosing' }>;
	imports: Imports;
}): ReactElement {
	const files = useRef<HTMLInputElement>(null);
	const textId = useId();
	const [text, setText] = useState(state.text);
	return (
		<Dialog
			title="Import a chart"
			size="medium"
			onClose={imports.close}
			ignoreOutsideClicks={text.trim() !== ''}
			actions={
				<>
					<Button onClick={imports.close}>Cancel</Button>
					<Button
						variant="primary"
						disabled={!text.trim()}
						onClick={() => void imports.importText(text)}
					>
						Import text
					</Button>
				</>
			}
		>
			<div className={styles.choose}>
				<div className={styles.files}>
					<Button icon={FileUp} onClick={() => files.current?.click()}>
						Choose files
					</Button>
					<p className={styles.note}>
						draw.io, Mermaid, Markdown with Mermaid in it, or a chart saved as JSON. You can also
						drop files anywhere on the page.
					</p>
					<input
						ref={files}
						type="file"
						accept={ImportFileTypes}
						multiple
						hidden
						onChange={(event) => void imports.importFiles([...(event.target.files ?? [])])}
					/>
				</div>
				<div className={styles.paste}>
					<label htmlFor={textId}>Or paste Mermaid</label>
					<textarea
						id={textId}
						className={styles.text}
						rows={9}
						spellCheck={false}
						placeholder={'flowchart LR\n  browser --> api --> database'}
						value={text}
						aria-invalid={state.problem ? true : undefined}
						aria-describedby={state.problem ? `${textId}-problem` : undefined}
						onChange={(event) => setText(event.target.value)}
					/>
					{state.problem && (
						<p id={`${textId}-problem`} role="alert" className={styles.problem}>
							{state.problem}
						</p>
					)}
				</div>
			</div>
		</Dialog>
	);
}

function ImportResults({
	outcomes,
	onClose,
}: {
	outcomes: ImportOutcome[];
	onClose: () => void;
}): ReactElement {
	const made = outcomes.filter(({ chart }) => chart).length;
	const title =
		made === 0
			? 'Nothing was imported'
			: made === outcomes.length
				? made === 1
					? 'Imported, with a few differences'
					: `Imported ${made} charts`
				: `Imported ${made} of ${outcomes.length}`;
	return (
		<Dialog
			title={title}
			size="medium"
			onClose={onClose}
			actions={
				<Button data-autofocus onClick={onClose}>
					Done
				</Button>
			}
		>
			<ul className={styles.outcomes}>
				{outcomes.map(({ key, name, chart, warnings, problem }) => (
					<li key={key}>
						{chart ? (
							<Link to={`/charts/${chart.id}`} className={styles.name} onClick={onClose}>
								Open {chart.title}
							</Link>
						) : (
							<strong className={styles.name}>{name}</strong>
						)}
						{problem && <p className={styles.problem}>{problem}</p>}
						{warnings.length > 0 && (
							<ul className={styles.warnings}>
								{warnings.map((warning) => (
									<li key={warning}>{warning}</li>
								))}
							</ul>
						)}
					</li>
				))}
			</ul>
		</Dialog>
	);
}
