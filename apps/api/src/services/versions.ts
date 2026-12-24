import type { Actor, Version, VersionDetail } from '@chart/contract';
import { type ChartDocument, diffDocuments, type Id, newId } from '@chart/diagram';
import { and, desc, eq, isNull, notInArray, sql } from 'drizzle-orm';
import type { ChartDatabase } from '../database/index.ts';
import { ChartVersionsTable } from '../database/schema.ts';
import { NotFoundError } from '../utils/errors.ts';

const automaticVersionsKept = 100;

export interface VersionSnapshot {
	chartId: Id;
	revision: number;
	document: ChartDocument;
	nodeCount: number;
	edgeCount: number;
	/** Who had made the changes being captured, which is not always who caused the version. */
	actor: Actor;
	at: Date;
}

const summaryColumns = {
	id: ChartVersionsTable.id,
	name: ChartVersionsTable.name,
	reason: ChartVersionsTable.reason,
	revision: ChartVersionsTable.revision,
	createdAt: ChartVersionsTable.createdAt,
	actorKind: ChartVersionsTable.actorKind,
	actorName: ChartVersionsTable.actorName,
	nodeCount: ChartVersionsTable.nodeCount,
	edgeCount: ChartVersionsTable.edgeCount,
};

type SummaryRow = Pick<typeof ChartVersionsTable.$inferSelect, keyof typeof summaryColumns>;

/** Two versions can share a millisecond, and only the row number tells them apart. */
const newestFirst = [desc(ChartVersionsTable.createdAt), desc(sql`rowid`)];

function toVersion({ actorKind, actorName, ...row }: SummaryRow): Version {
	return { ...row, actor: { kind: actorKind, name: actorName } };
}

export class VersionStore {
	constructor(private readonly db: ChartDatabase) {}

	list(chartId: Id): Version[] {
		return this.db
			.select(summaryColumns)
			.from(ChartVersionsTable)
			.where(eq(ChartVersionsTable.chartId, chartId))
			.orderBy(...newestFirst)
			.all()
			.map(toVersion);
	}

	get(chartId: Id, versionId: Id): VersionDetail {
		const row = this.db
			.select({ ...summaryColumns, document: ChartVersionsTable.document })
			.from(ChartVersionsTable)
			.where(and(eq(ChartVersionsTable.chartId, chartId), eq(ChartVersionsTable.id, versionId)))
			.get();
		if (!row) {
			throw new NotFoundError(
				`Chart ${chartId} has no version ${versionId}`,
				'That version no longer exists.',
				'VERSION_NOT_FOUND',
			);
		}
		const { document, ...summary } = row;
		return { ...toVersion(summary), document };
	}

	newestCreatedAt(chartId: Id): string | null {
		return this.findNewest(chartId)?.createdAt ?? null;
	}

	saveNamed(snapshot: VersionSnapshot, name: string): Version {
		return this.insert(snapshot, name, 'manual');
	}

	/** Saves nothing when the newest version already holds the same drawing. */
	saveAutomatic(
		snapshot: VersionSnapshot,
		reason: Exclude<Version['reason'], 'manual'>,
	): Version | null {
		const newest = this.findNewest(snapshot.chartId);
		if (newest && this.holds(newest, snapshot)) return null;
		const version = this.insert(snapshot, null, reason);
		this.prune(snapshot.chartId);
		return version;
	}

	private findNewest(chartId: Id): Pick<Version, 'id' | 'revision' | 'createdAt'> | undefined {
		return this.db
			.select({
				id: ChartVersionsTable.id,
				revision: ChartVersionsTable.revision,
				createdAt: ChartVersionsTable.createdAt,
			})
			.from(ChartVersionsTable)
			.where(eq(ChartVersionsTable.chartId, chartId))
			.orderBy(...newestFirst)
			.limit(1)
			.get();
	}

	private holds(version: Pick<Version, 'id' | 'revision'>, snapshot: VersionSnapshot): boolean {
		if (version.revision === snapshot.revision) return true;
		const { document } = this.get(snapshot.chartId, version.id);
		return diffDocuments(document, snapshot.document).length === 0;
	}

	private insert(
		{ actor, at, ...snapshot }: VersionSnapshot,
		name: string | null,
		reason: Version['reason'],
	): Version {
		const row = {
			...snapshot,
			id: newId(),
			name,
			reason,
			actorKind: actor.kind,
			actorName: actor.name,
			createdAt: at.toISOString(),
		};
		this.db.insert(ChartVersionsTable).values(row).run();
		const { chartId: _chartId, document: _document, ...summary } = row;
		return toVersion(summary);
	}

	private prune(chartId: Id): void {
		const isAutomatic = and(
			eq(ChartVersionsTable.chartId, chartId),
			isNull(ChartVersionsTable.name),
		);
		const kept = this.db
			.select({ id: ChartVersionsTable.id })
			.from(ChartVersionsTable)
			.where(isAutomatic)
			.orderBy(...newestFirst)
			.limit(automaticVersionsKept);
		this.db
			.delete(ChartVersionsTable)
			.where(and(isAutomatic, notInArray(ChartVersionsTable.id, kept)))
			.run();
	}
}
