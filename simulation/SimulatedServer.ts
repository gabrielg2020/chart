import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Actor, type Chart, type ChartEvent, ChartSchema } from '@chart/contract';
import type { ChartDocument, Id, Operation } from '@chart/diagram';
import { type DatabaseConnection, openDatabase } from '../apps/api/src/database/index.ts';
import { ChartService, Owner } from '../apps/api/src/services/charts.ts';
import { openTestDatabase, TestMigrationsDir } from '../apps/api/src/testing/database.ts';
import { ServiceError } from '../apps/api/src/utils/errors.ts';
import { RefusedChangeError } from '../apps/web/src/editor/state/sync.ts';
import { DiaryPageId } from './Diary.ts';

/** Anything holding this text is turned down, as a change that breaks a rule of the server would be. */
export const ForbiddenText = 'the server refuses this';

const Agent: Actor = { kind: 'agent', name: 'Claude' };

interface Backup {
	database: Buffer;
	applied: Set<Operation>;
}

/** What arrives at the other end of a connection. */
export function overTheWire<Value>(value: Value): Value {
	return JSON.parse(JSON.stringify(value)) as Value;
}

function notesChangedBy(operations: readonly Operation[]): Id[] {
	return operations.flatMap((operation) => {
		if (operation.type === 'putNode' && operation.pageId === DiaryPageId) return operation.node.id;
		if (operation.type === 'removeNode' && operation.pageId === DiaryPageId) return operation.id;
		return [];
	});
}

/** The real chart service and database, which can also restart or be put back to an older copy. */
export class SimulatedServer {
	readonly chartId: Id;
	readonly problems: string[] = [];
	/** Goes up with every restart, which breaks off whatever was on its way. */
	starts = 0;
	private connection: DatabaseConnection = openTestDatabase();
	private charts: ChartService;
	private readonly folder = mkdtempSync(join(tmpdir(), 'chart-simulation-'));
	/** Each change made in a tab may count once, whatever batch it arrives in. */
	private applied = new Set<Operation>();
	private backup: Backup | null = null;

	constructor(
		document: ChartDocument,
		/** Told about notes that have a good reason not to be in the chart, or to be back in it. */
		private readonly excuse: (notes: Iterable<Id>) => void,
	) {
		this.charts = this.openCharts();
		this.chartId = this.charts.create({ title: 'Simulated', folder: null, document }, Owner).id;
	}

	get chart(): Chart {
		return this.charts.get(this.chartId);
	}

	get isInBin(): boolean {
		return this.charts.getSummary(this.chartId).deletedAt !== null;
	}

	fetchChart(): Chart {
		return ChartSchema.parse(overTheWire(this.chart));
	}

	/** Takes the operations as the tab holds them, to notice one that it sends twice. */
	apply(batchId: Id, operations: Operation[]): number {
		if (JSON.stringify(operations).includes(ForbiddenText)) {
			throw new RefusedChangeError('Refused by the simulation', 'That is not allowed.');
		}
		const before = this.charts.getSummary(this.chartId).revision;
		const { revision } = this.accept(batchId, operations);
		if (revision > before) this.countAsApplied(operations);
		return revision;
	}

	editAsAgent(change: (document: ChartDocument) => ChartDocument): void {
		if (!this.isInBin) this.charts.edit(this.chartId, Agent, change);
	}

	rename(title: string): void {
		if (!this.isInBin) this.charts.updateDetails(this.chartId, { title });
	}

	moveToBin(): void {
		this.charts.moveToBin(this.chartId);
	}

	restoreFromBin(): void {
		this.charts.restoreFromBin(this.chartId);
	}

	/** Returns how to stop listening. The revision comes first, as it does on a real connection. */
	listen(listener: (event: ChartEvent) => void): () => void {
		const send = (event: ChartEvent): void => listener(overTheWire(event));
		const stop = this.charts.subscribe(this.chartId, send);
		send({ type: 'ready', revision: this.charts.getSummary(this.chartId).revision });
		return stop;
	}

	restart(): void {
		this.starts += 1;
		this.charts = this.openCharts();
	}

	backUp(): void {
		this.backup = {
			database: this.connection.sqlite.serialize(),
			applied: new Set(this.applied),
		};
	}

	/** Starts again from the last backup, as an owner would after losing the database. */
	goBack(): void {
		if (!this.backup) return;
		const path = join(this.folder, `${this.starts}.db`);
		writeFileSync(path, this.backup.database);
		this.connection.close();
		this.connection = openDatabase({ path, migrationsDir: TestMigrationsDir });
		// Whatever was saved since is gone, and tabs may send some of it again and not the rest.
		const { applied } = this.backup;
		this.excuse(notesChangedBy([...this.applied].filter((operation) => !applied.has(operation))));
		this.applied = new Set(applied);
		this.restart();
	}

	close(): void {
		this.connection.close();
		rmSync(this.folder, { recursive: true, force: true });
	}

	private openCharts(): ChartService {
		const clock = (): Date => new Date();
		return new ChartService({ db: this.connection.db, publicUrl: 'http://simulated', clock });
	}

	private accept(batchId: Id, operations: Operation[]): { revision: number } {
		try {
			return this.charts.apply(this.chartId, batchId, overTheWire(operations), Owner);
		} catch (error) {
			if (!(error instanceof ServiceError)) throw error;
			if (this.isInBin) this.excuse(notesChangedBy(operations));
			else this.problems.push(`the server refused a good change: ${error.message}`);
			throw new RefusedChangeError(error.message, error.userMessage ?? '');
		}
	}

	private countAsApplied(operations: readonly Operation[]): void {
		if (operations.some((operation) => this.applied.has(operation))) {
			this.problems.push('a change was applied twice');
		}
		for (const operation of operations) this.applied.add(operation);
	}
}
