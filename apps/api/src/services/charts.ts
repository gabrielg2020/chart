import type {
	Actor,
	Chart,
	ChartEvent,
	ChartSummary,
	SharedChart,
	ShareResponse,
	UpdateChartRequest,
	Version,
	VersionDetail,
} from '@chart/contract';
import {
	applyOperations,
	type ChartDocument,
	ChartDocumentSchema,
	createDocument,
	diffDocuments,
	type Id,
	Limits,
	newId,
	type Operation,
	OperationSchema,
	tidyPage,
} from '@chart/diagram';
import { and, desc, eq, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import type { Logger } from 'pino';
import { z } from 'zod';
import type { ChartDatabase } from '../database/index.ts';
import { AppliedBatchesTable, ChartSharesTable, ChartsTable } from '../database/schema.ts';
import { ConflictError, InvalidRequestError, NotFoundError } from '../utils/errors.ts';

import { parseWith } from '../utils/validation.ts';
import { createSecret } from './access/secrets.ts';
import { checkDocument, countElements } from './documentRules.ts';
import { LiveEvents } from './liveEvents.ts';
import { type VersionSnapshot, VersionStore } from './versions.ts';

export const Owner: Actor = { kind: 'owner', name: 'You' };

const agentPauseInMs = 30 * 60 * 1000;
const periodicVersionInMs = 20 * 60 * 1000;
const answersKept = 1_000;
const documentsInMemory = 20;
const longestTitle = 200;

const OperationsSchema = z.array(OperationSchema);

const detailColumns = {
	id: ChartsTable.id,
	title: ChartsTable.title,
	folder: ChartsTable.folder,
	revision: ChartsTable.revision,
	nodeCount: ChartsTable.nodeCount,
	edgeCount: ChartsTable.edgeCount,
	createdAt: ChartsTable.createdAt,
	updatedAt: ChartsTable.updatedAt,
	deletedAt: ChartsTable.deletedAt,
	editedAt: ChartsTable.editedAt,
	editedByKind: ChartsTable.editedByKind,
	editedByName: ChartsTable.editedByName,
	shared: sql<number>`exists (select 1 from chart_shares where chart_shares.chart_id = charts.id)`,
};

type DetailRow = Omit<typeof ChartsTable.$inferSelect, 'document'> & { shared: number };

export interface ChartServiceOptions {
	db: ChartDatabase;
	/** Where shared links point, without a slash at the end. */
	publicUrl: string;
	clock?: () => Date;
	logger?: Logger;
}

function toSummary({
	editedAt: _editedAt,
	editedByKind,
	editedByName,
	shared,
	...row
}: DetailRow): ChartSummary {
	return {
		...row,
		lastEditedBy: { kind: editedByKind, name: editedByName },
		shared: shared === 1,
	};
}

export class ChartService {
	private readonly db: ChartDatabase;
	private readonly publicUrl: string;
	private readonly clock: () => Date;
	private readonly versions: VersionStore;
	private readonly events: LiveEvents;
	/** Newest last. Editing sends many small changes to one chart, and parsing it is the slow part. */
	private readonly documents = new Map<Id, { revision: number; document: ChartDocument }>();

	constructor({ db, publicUrl, clock = () => new Date(), logger }: ChartServiceOptions) {
		this.db = db;
		this.publicUrl = publicUrl;
		this.clock = clock;
		this.versions = new VersionStore(db);
		this.events = new LiveEvents(logger);
	}

	list(options: { bin?: boolean; query?: string; folder?: string } = {}): ChartSummary[] {
		const { bin = false, query, folder } = options;
		const wanted = query?.trim().toLocaleLowerCase();
		return this.db
			.select(detailColumns)
			.from(ChartsTable)
			.where(
				and(
					bin ? isNotNull(ChartsTable.deletedAt) : isNull(ChartsTable.deletedAt),
					folder === undefined ? undefined : eq(ChartsTable.folder, folder),
				),
			)
			.orderBy(desc(bin ? ChartsTable.deletedAt : ChartsTable.updatedAt), desc(sql`rowid`))
			.all()
			.filter(
				({ title, folder }) =>
					!wanted || `${title}\n${folder ?? ''}`.toLocaleLowerCase().includes(wanted),
			)
			.map(toSummary);
	}

	get(id: Id): Chart {
		const row = this.findRow(id);
		return { ...toSummary(row), document: this.readDocument(row) };
	}

	getSummary(id: Id): ChartSummary {
		return toSummary(this.findRow(id));
	}

	create(
		request: { title: string; folder: string | null; document?: ChartDocument },
		actor: Actor,
	): Chart {
		const document = this.acceptDocument(request.document ?? createDocument());
		const now = this.clock().toISOString();
		const id = newId();
		this.db
			.insert(ChartsTable)
			.values({
				id,
				title: request.title,
				folder: request.folder,
				revision: 0,
				document,
				...countElements(document),
				createdAt: now,
				updatedAt: now,
				editedAt: now,
				editedByKind: actor.kind,
				editedByName: actor.name,
			})
			.run();
		this.remember(id, 0, document);
		return this.get(id);
	}

	updateDetails(id: Id, changes: UpdateChartRequest): ChartSummary {
		const row = this.findEditableRow(id);
		const title = changes.title ?? row.title;
		const folder = changes.folder === undefined ? row.folder : changes.folder;
		if (title !== row.title || folder !== row.folder) {
			this.db
				.update(ChartsTable)
				.set({ title, folder, updatedAt: this.clock().toISOString() })
				.where(eq(ChartsTable.id, id))
				.run();
			this.events.publish(id, { type: 'details', title, folder });
		}
		return this.getSummary(id);
	}

	/** Sending the same batch again changes nothing and gets the first answer back. */
	apply(id: Id, batchId: Id, operations: Operation[], actor: Actor): { revision: number } {
		if (operations.length > Limits.operationsPerBatch) {
			throw new InvalidRequestError(
				`Batch of ${operations.length} operations for chart ${id}`,
				'That is too much to change at once.',
				'TOO_MANY_OPERATIONS',
			);
		}
		return { revision: this.commit(id, batchId, operations, actor) };
	}

	/** Changes a chart by describing how it should look afterwards. */
	edit(id: Id, actor: Actor, change: (document: ChartDocument) => ChartDocument): Chart {
		const current = this.readDocument(this.findEditableRow(id));
		const operations = diffDocuments(current, change(current));
		if (operations.length > 0) {
			this.commit(id, newId(), operations, actor);
		}
		return this.get(id);
	}

	moveToBin(id: Id): void {
		const row = this.findRow(id);
		if (row.deletedAt !== null) return;
		this.db
			.update(ChartsTable)
			.set({ deletedAt: this.clock().toISOString() })
			.where(eq(ChartsTable.id, id))
			.run();
		this.documents.delete(id);
		this.events.publish(id, { type: 'deleted' });
	}

	restoreFromBin(id: Id): ChartSummary {
		if (this.findRow(id).deletedAt !== null) {
			this.db.update(ChartsTable).set({ deletedAt: null }).where(eq(ChartsTable.id, id)).run();
			this.events.publish(id, { type: 'restored' });
		}
		return this.getSummary(id);
	}

	/** Only for a chart already in the bin, so that nothing is lost in one step. */
	deleteForever(id: Id): void {
		if (this.findRow(id).deletedAt === null) {
			throw new ConflictError(
				`Chart ${id} is not in the bin`,
				'Move the chart to the bin first.',
				'CHART_NOT_IN_BIN',
			);
		}
		this.db.delete(ChartsTable).where(eq(ChartsTable.id, id)).run();
		this.documents.delete(id);
		this.events.publish(id, { type: 'deleted' });
	}

	duplicate(id: Id): Chart {
		const row = this.findEditableRow(id);
		const suffix = ' copy';
		return this.create(
			{
				title: `${row.title.slice(0, longestTitle - suffix.length).trimEnd()}${suffix}`,
				folder: row.folder,
				document: this.readDocument(row),
			},
			Owner,
		);
	}

	listVersions(id: Id): Version[] {
		this.findRow(id);
		return this.versions.list(id);
	}

	getVersion(id: Id, versionId: Id): VersionDetail {
		this.findRow(id);
		return this.versions.get(id, versionId);
	}

	saveVersion(id: Id, name: string): Version {
		return this.versions.saveNamed(this.snapshot(this.findEditableRow(id)), name);
	}

	/** Goes in as an ordinary change, so an open editor sees it live and can undo it. */
	restoreVersion(id: Id, versionId: Id, actor: Actor): Chart {
		const { document } = this.versions.get(id, versionId);
		const row = this.findEditableRow(id);
		const operations = diffDocuments(this.readDocument(row), document);
		if (operations.length > 0) {
			this.write(() => {
				this.versions.saveAutomatic(this.snapshot(row), 'before-restore');
			});
			this.commit(id, newId(), operations, actor);
		}
		return this.get(id);
	}

	/** Gives the same link for as long as the chart is shared. Stopping and starting makes a new one. */
	share(id: Id): ShareResponse {
		this.findEditableRow(id);
		this.db
			.insert(ChartSharesTable)
			.values({ chartId: id, token: createSecret(), createdAt: this.clock().toISOString() })
			.onConflictDoNothing()
			.run();
		const { token } = this.db
			.select({ token: ChartSharesTable.token })
			.from(ChartSharesTable)
			.where(eq(ChartSharesTable.chartId, id))
			.get() as { token: string };
		return { token, url: `${this.publicUrl}/shared/${token}` };
	}

	stopSharing(id: Id): void {
		this.findRow(id);
		this.db.delete(ChartSharesTable).where(eq(ChartSharesTable.chartId, id)).run();
	}

	getShared(token: string): SharedChart {
		const { title, updatedAt, document } = this.get(this.findSharedId(token));
		return { title, updatedAt, document };
	}

	/** The chart a link opens. Looked up every time, so a stopped link stops at once. */
	findSharedId(token: string): Id {
		const share = this.db
			.select({ id: ChartsTable.id })
			.from(ChartSharesTable)
			.innerJoin(ChartsTable, eq(ChartsTable.id, ChartSharesTable.chartId))
			.where(and(eq(ChartSharesTable.token, token), isNull(ChartsTable.deletedAt)))
			.get();
		if (!share) {
			throw new NotFoundError(
				'No chart is shared with that token',
				'This link does not work any more.',
				'LINK_NOT_FOUND',
			);
		}
		return share.id;
	}

	subscribe(id: Id, listener: (event: ChartEvent) => void): () => void {
		this.findRow(id);
		return this.events.subscribe(id, listener);
	}

	countSubscribers(id: Id): number {
		return this.events.countListeners(id);
	}

	private commit(id: Id, batchId: Id, received: Operation[], actor: Actor): number {
		const operations = parseWith(OperationsSchema, received, 'INVALID_OPERATIONS');
		const saved = this.write(() => {
			const row = this.findRow(id);
			const answered = this.findAnswer(id, batchId);
			if (answered !== undefined) return { revision: answered, document: null };

			this.refuseInBin(row);
			const before = this.readDocument(row);
			const document = applyOperations(before, operations);
			checkDocument(document, before);

			const now = this.clock();
			const reason = this.reasonToSaveFirst(row, actor, now);
			if (reason) this.versions.saveAutomatic(this.snapshot(row), reason);

			const revision = row.revision + 1;
			this.db
				.update(ChartsTable)
				.set({
					revision,
					document,
					...countElements(document),
					updatedAt: now.toISOString(),
					editedAt: now.toISOString(),
					editedByKind: actor.kind,
					editedByName: actor.name,
				})
				.where(eq(ChartsTable.id, id))
				.run();
			this.rememberAnswer(id, batchId, revision);
			return { revision, document };
		});

		if (saved.document) {
			this.remember(id, saved.revision, saved.document);
			this.events.publish(id, {
				type: 'operations',
				revision: saved.revision,
				batchId,
				actor,
				operations,
			});
		}
		return saved.revision;
	}

	/** An agent taking over from anyone else, or a long stretch of work, is worth a way back. */
	private reasonToSaveFirst(
		row: DetailRow,
		actor: Actor,
		now: Date,
	): 'before-agent' | 'periodic' | null {
		if (actor.kind === 'agent') {
			const isCarryingOn =
				row.editedByKind === 'agent' &&
				row.editedByName === actor.name &&
				now.getTime() - Date.parse(row.editedAt) <= agentPauseInMs;
			return isCarryingOn ? null : 'before-agent';
		}
		const lastSaved = this.versions.newestCreatedAt(row.id) ?? row.createdAt;
		return now.getTime() - Date.parse(lastSaved) > periodicVersionInMs ? 'periodic' : null;
	}

	private snapshot(row: DetailRow): VersionSnapshot {
		return {
			chartId: row.id,
			revision: row.revision,
			document: this.readDocument(row),
			nodeCount: row.nodeCount,
			edgeCount: row.edgeCount,
			actor: { kind: row.editedByKind, name: row.editedByName },
			at: this.clock(),
		};
	}

	private findAnswer(chartId: Id, batchId: Id): number | undefined {
		return this.db
			.select({ revision: AppliedBatchesTable.revision })
			.from(AppliedBatchesTable)
			.where(
				and(eq(AppliedBatchesTable.chartId, chartId), eq(AppliedBatchesTable.batchId, batchId)),
			)
			.get()?.revision;
	}

	private rememberAnswer(chartId: Id, batchId: Id, revision: number): void {
		this.db.insert(AppliedBatchesTable).values({ chartId, batchId, revision }).run();
		this.db
			.delete(AppliedBatchesTable)
			.where(
				and(
					eq(AppliedBatchesTable.chartId, chartId),
					lt(AppliedBatchesTable.revision, revision - answersKept),
				),
			)
			.run();
	}

	private findRow(id: Id): DetailRow {
		const row = this.db.select(detailColumns).from(ChartsTable).where(eq(ChartsTable.id, id)).get();
		if (!row) {
			throw new NotFoundError(
				`There is no chart ${id}`,
				'That chart no longer exists.',
				'CHART_NOT_FOUND',
			);
		}
		return row;
	}

	private findEditableRow(id: Id): DetailRow {
		const row = this.findRow(id);
		this.refuseInBin(row);
		return row;
	}

	private refuseInBin(row: DetailRow): void {
		if (row.deletedAt === null) return;
		throw new ConflictError(
			`Chart ${row.id} is in the bin`,
			'This chart is in the bin. Restore it first.',
			'CHART_IN_BIN',
		);
	}

	private readDocument({ id, revision }: Pick<DetailRow, 'id' | 'revision'>): ChartDocument {
		const held = this.documents.get(id);
		if (held?.revision === revision) {
			this.remember(id, revision, held.document);
			return held.document;
		}
		const row = this.db
			.select({ document: ChartsTable.document })
			.from(ChartsTable)
			.where(eq(ChartsTable.id, id))
			.get();
		if (!row) throw new NotFoundError(`Chart ${id} went away while it was being read`);
		this.remember(id, revision, row.document);
		return row.document;
	}

	private remember(id: Id, revision: number, document: ChartDocument): void {
		this.documents.delete(id);
		this.documents.set(id, { revision, document });
		const [oldest] = this.documents.keys();
		if (this.documents.size > documentsInMemory && oldest !== undefined) {
			this.documents.delete(oldest);
		}
	}

	private acceptDocument(received: ChartDocument): ChartDocument {
		const document = parseWith(ChartDocumentSchema, received, 'INVALID_DOCUMENT');
		const tidy = { ...document, pages: document.pages.map(tidyPage) };
		checkDocument(tidy);
		return tidy;
	}

	/** Takes the write lock at the start, so a command line tool writing meanwhile just waits. */
	private write<Result>(work: () => Result): Result {
		return this.db.transaction(work, { behavior: 'immediate' });
	}
}
