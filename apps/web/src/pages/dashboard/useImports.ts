import type { ChartSummary } from '@chart/contract';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { userMessageFor } from '../../api/client.ts';
import { useImportChart } from '../../api/queries.ts';
import {
	ImportFileError,
	type ImportSource,
	readImport,
	titleFromFileName,
} from './importSources.ts';

export interface ImportOutcome {
	key: string;
	/** The file it came from, or the title it was given. */
	name: string;
	chart: ChartSummary | null;
	warnings: string[];
	problem: string | null;
}

export type ImportState =
	| { step: 'closed' }
	| { step: 'choosing'; text: string; problem: string | null }
	| { step: 'working'; name: string }
	| { step: 'finished'; outcomes: ImportOutcome[] };

export interface Imports {
	state: ImportState;
	open: (text?: string) => void;
	/** Also gives up on whatever has not been sent yet. */
	close: () => void;
	importFiles: (files: File[]) => Promise<void>;
	importText: (text: string) => Promise<void>;
}

function problemFrom(error: unknown): string {
	return error instanceof ImportFileError ? error.userMessage : userMessageFor(error);
}

async function readText(file: File): Promise<string> {
	try {
		return await file.text();
	} catch {
		// A dropped folder arrives looking like a file.
		throw new ImportFileError(
			'It could not be read. If it is a folder, drop the files inside it instead.',
		);
	}
}

/** Opens the chart when there is one and it came across whole. Otherwise says what happened. */
export function useImports(folder: string | null): Imports {
	const navigate = useNavigate();
	const importChart = useImportChart();
	const [state, setState] = useState<ImportState>({ step: 'closed' });
	/** Changes when an import starts or is closed, so an older one knows to stop where it is. */
	const latest = useRef(0);
	const begin = (): (() => boolean) => {
		const mine = ++latest.current;
		return () => latest.current === mine;
	};
	useEffect(() => () => void latest.current++, []);

	const send = async (
		name: string,
		sources: ImportSource[],
		isWanted: () => boolean,
	): Promise<ImportOutcome[]> => {
		const outcomes: ImportOutcome[] = [];
		for (const source of sources) {
			if (!isWanted()) break;
			const outcome = { key: crypto.randomUUID(), name: sources.length > 1 ? source.title : name };
			try {
				const { chart, warnings } = await importChart.mutateAsync({ ...source, folder });
				outcomes.push({ ...outcome, chart, warnings, problem: null });
			} catch (error) {
				outcomes.push({ ...outcome, chart: null, warnings: [], problem: problemFrom(error) });
			}
		}
		return outcomes;
	};

	const finish = (outcomes: ImportOutcome[]): void => {
		const [only] = outcomes;
		if (outcomes.length === 1 && only?.chart && only.warnings.length === 0) {
			setState({ step: 'closed' });
			void navigate(`/charts/${only.chart.id}`);
		} else setState({ step: 'finished', outcomes });
	};

	return {
		state,
		open: (text = '') => setState({ step: 'choosing', text, problem: null }),
		close: () => {
			latest.current++;
			setState({ step: 'closed' });
		},
		async importFiles(files) {
			if (files.length === 0 || state.step === 'working') return;
			const isWanted = begin();
			const outcomes: ImportOutcome[] = [];
			for (const file of files) {
				if (!isWanted()) return;
				setState({ step: 'working', name: file.name });
				try {
					const sources = readImport(await readText(file), titleFromFileName(file.name));
					outcomes.push(...(await send(file.name, sources, isWanted)));
				} catch (error) {
					outcomes.push({
						key: crypto.randomUUID(),
						name: file.name,
						chart: null,
						warnings: [],
						problem: problemFrom(error),
					});
				}
			}
			if (isWanted()) finish(outcomes);
		},
		async importText(text) {
			let sources: ImportSource[];
			try {
				sources = readImport(text, 'Imported chart');
			} catch (error) {
				setState({ step: 'choosing', text, problem: problemFrom(error) });
				return;
			}
			const isWanted = begin();
			setState({ step: 'working', name: 'your text' });
			const outcomes = await send('Pasted text', sources, isWanted);
			if (!isWanted()) return;
			const [only] = outcomes;
			// Nothing was made, so give the text back to be corrected.
			if (outcomes.length === 1 && only?.problem) {
				setState({ step: 'choosing', text, problem: only.problem });
			} else finish(outcomes);
		},
	};
}
