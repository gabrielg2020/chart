import { AccessScopes, type Actor, type Version } from '@chart/contract';
import type { ChartDocument } from '@chart/diagram';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Times are ISO strings in UTC, so they sort and compare as text. */
export const ChartsTable = sqliteTable(
	'charts',
	{
		id: text('id').primaryKey(),
		title: text('title').notNull(),
		folder: text('folder'),
		revision: integer('revision').notNull(),
		document: text('document', { mode: 'json' }).$type<ChartDocument>().notNull(),
		nodeCount: integer('node_count').notNull(),
		edgeCount: integer('edge_count').notNull(),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull(),
		deletedAt: text('deleted_at'),
		/** When the drawing itself last changed. A new title moves `updatedAt` only. */
		editedAt: text('edited_at').notNull(),
		editedByKind: text('edited_by_kind').$type<Actor['kind']>().notNull(),
		editedByName: text('edited_by_name').notNull(),
	},
	(table) => [index('charts_deleted_updated').on(table.deletedAt, table.updatedAt)],
);

export const ChartVersionsTable = sqliteTable(
	'chart_versions',
	{
		id: text('id').primaryKey(),
		chartId: text('chart_id')
			.notNull()
			.references(() => ChartsTable.id, { onDelete: 'cascade' }),
		name: text('name'),
		reason: text('reason').$type<Version['reason']>().notNull(),
		revision: integer('revision').notNull(),
		document: text('document', { mode: 'json' }).$type<ChartDocument>().notNull(),
		nodeCount: integer('node_count').notNull(),
		edgeCount: integer('edge_count').notNull(),
		actorKind: text('actor_kind').$type<Actor['kind']>().notNull(),
		actorName: text('actor_name').notNull(),
		createdAt: text('created_at').notNull(),
	},
	(table) => [index('chart_versions_chart_created').on(table.chartId, table.createdAt)],
);

/** Answers already given, so a batch sent twice is only applied once. */
export const AppliedBatchesTable = sqliteTable(
	'applied_batches',
	{
		chartId: text('chart_id')
			.notNull()
			.references(() => ChartsTable.id, { onDelete: 'cascade' }),
		batchId: text('batch_id').notNull(),
		revision: integer('revision').notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.chartId, table.batchId] }),
		index('applied_batches_chart_revision').on(table.chartId, table.revision),
	],
);

/** A chart can have several links, because a link cannot be read back from its hash. */
/** The link is kept as it is, not hashed, so the owner can copy it again. The chart sits beside it anyway. */
export const ChartSharesTable = sqliteTable('chart_shares', {
	chartId: text('chart_id')
		.primaryKey()
		.references(() => ChartsTable.id, { onDelete: 'cascade' }),
	token: text('token').notNull().unique(),
	createdAt: text('created_at').notNull(),
});

export const SettingsTable = sqliteTable('settings', {
	key: text('key').primaryKey(),
	value: text('value').notNull(),
	updatedAt: text('updated_at').notNull(),
});

/** Browsers the owner has signed in with, whose wrong passwords are counted apart from everyone's. */
export const DevicesTable = sqliteTable('devices', {
	id: text('id').primaryKey(),
	tokenHash: text('token_hash').notNull().unique(),
	createdAt: text('created_at').notNull(),
	expiresAt: text('expires_at').notNull(),
});

export const SessionsTable = sqliteTable('sessions', {
	id: text('id').primaryKey(),
	tokenHash: text('token_hash').notNull().unique(),
	deviceId: text('device_id').references(() => DevicesTable.id, { onDelete: 'cascade' }),
	userAgent: text('user_agent').notNull(),
	createdAt: text('created_at').notNull(),
	lastUsedAt: text('last_used_at').notNull(),
	expiresAt: text('expires_at').notNull(),
});

export const AccessTokensTable = sqliteTable('access_tokens', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	scope: text('scope', { enum: AccessScopes }).notNull(),
	tokenHash: text('token_hash').notNull().unique(),
	hint: text('hint').notNull(),
	createdAt: text('created_at').notNull(),
	lastUsedAt: text('last_used_at'),
});

export const OauthClientsTable = sqliteTable('oauth_clients', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	redirectUris: text('redirect_uris', { mode: 'json' }).$type<string[]>().notNull(),
	createdAt: text('created_at').notNull(),
	/** Null until the owner first lets it in. One that never gets that far is soon removed. */
	lastUsedAt: text('last_used_at'),
});

/** Waiting for the owner to allow or refuse. */
export const OauthRequestsTable = sqliteTable('oauth_requests', {
	id: text('id').primaryKey(),
	clientId: text('client_id')
		.notNull()
		.references(() => OauthClientsTable.id, { onDelete: 'cascade' }),
	redirectUri: text('redirect_uri').notNull(),
	state: text('state'),
	codeChallenge: text('code_challenge').notNull(),
	scope: text('scope', { enum: AccessScopes }).notNull(),
	resource: text('resource'),
	createdAt: text('created_at').notNull(),
	expiresAt: text('expires_at').notNull(),
});

/** One for each connected app. */
export const OauthGrantsTable = sqliteTable('oauth_grants', {
	id: text('id').primaryKey(),
	clientId: text('client_id')
		.notNull()
		.references(() => OauthClientsTable.id, { onDelete: 'cascade' }),
	scope: text('scope', { enum: AccessScopes }).notNull(),
	resource: text('resource'),
	createdAt: text('created_at').notNull(),
	lastUsedAt: text('last_used_at'),
});

export const OauthCodesTable = sqliteTable('oauth_codes', {
	codeHash: text('code_hash').primaryKey(),
	clientId: text('client_id')
		.notNull()
		.references(() => OauthClientsTable.id, { onDelete: 'cascade' }),
	redirectUri: text('redirect_uri').notNull(),
	codeChallenge: text('code_challenge').notNull(),
	scope: text('scope', { enum: AccessScopes }).notNull(),
	resource: text('resource'),
	createdAt: text('created_at').notNull(),
	expiresAt: text('expires_at').notNull(),
	/** Kept after use, so a code presented twice can be spotted and its grant revoked. */
	usedAt: text('used_at'),
	grantId: text('grant_id').references(() => OauthGrantsTable.id, { onDelete: 'cascade' }),
});

export const OauthTokensTable = sqliteTable(
	'oauth_tokens',
	{
		id: text('id').primaryKey(),
		grantId: text('grant_id')
			.notNull()
			.references(() => OauthGrantsTable.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: ['access', 'refresh'] }).notNull(),
		/** The refresh token this one was swapped for. Null for the first pair of a grant. */
		parentId: text('parent_id'),
		scope: text('scope', { enum: AccessScopes }).notNull(),
		tokenHash: text('token_hash').notNull().unique(),
		createdAt: text('created_at').notNull(),
		expiresAt: text('expires_at').notNull(),
		/** Set when a refresh token has been swapped for a new one. Seeing it again means a leak. */
		replacedAt: text('replaced_at'),
	},
	(table) => [index('oauth_tokens_grant').on(table.grantId)],
);
