import type { Actor } from '@chart/contract';
import { type Id, inflateRect, nodeOuterRect, type Page, unionRects } from '@chart/diagram';
import {
	type AuthInfo,
	type CallToolResult,
	createMcpHandler,
	getOAuthProtectedResourceMetadataUrl,
	hostHeaderValidationResponse,
	McpServer,
	OAuthError,
	OAuthErrorCode,
	originValidationResponse,
	ResourceTemplate,
	requireBearerAuth,
} from '@modelcontextprotocol/server';
import type { Logger } from 'pino';
import type { AccessService } from '../services/access/index.ts';
import { outlineChart } from '../services/agents/outline.ts';
import type { ChartService } from '../services/charts.ts';
import type { PictureService } from '../services/pictures.ts';
import { ServiceError } from '../utils/errors.ts';
import { instructionsFor } from './instructions.ts';
import { openChart, type PictureOptions, type Tool, type ToolContext } from './tool.ts';
import { Tools } from './tools/index.ts';

/** Large enough to read labels, small enough not to crowd an agent's context. */
const pictureSide = 1_400;
const cropMargin = 80;
/** For every agent together. They wait in turn, and the owner's own pictures go first. */
const drawingsForAgents = 24;
const runningVersion = '1.2.0'; // x-release-please-version
const agentOrigins = ['claude.ai', 'claude.com'];

export interface McpEndpoint {
	/** The answer for a request that may not come in, judged by its headers alone. */
	refuse(request: Request): Promise<Response | null>;
	fetch(request: Request): Promise<Response>;
	close(): Promise<void>;
}

export interface McpEndpointOptions {
	charts: ChartService;
	access: AccessService;
	/** Where the owner's pictures come from. */
	pictures: PictureService;
	publicUrl: string;
	logger: Logger;
}

function drawPicture(
	pictures: PictureService,
	page: Page,
	{ theme, around }: PictureOptions,
	signal: AbortSignal,
): Promise<Uint8Array> {
	const area = unionRects(
		(around ?? []).flatMap((id) => {
			const node = page.nodes[id];
			return node ? [nodeOuterRect(node)] : [];
		}),
	);
	return pictures.drawPage(
		page,
		{
			theme,
			background: 'solid',
			format: 'png',
			scale: 2,
			maxSide: pictureSide,
			...(area ? { crop: inflateRect(area, cropMargin) } : {}),
		},
		{ name: 'agents', limit: drawingsForAgents, isPatient: true, signal },
	);
}

function explain(error: unknown, tool: Tool, logger: Logger): string {
	if (error instanceof ServiceError) return error.userMessage;
	if (error instanceof Error && 'userMessage' in error && typeof error.userMessage === 'string') {
		return error.userMessage;
	}
	logger.error({ err: error, tool: tool.name }, 'An MCP tool failed');
	return 'Something went wrong in Chart, and nothing was changed. Trying again may work.';
}

function registerTool(
	server: McpServer,
	tool: Tool,
	createContext: (signal: AbortSignal) => ToolContext,
	logger: Logger,
): void {
	server.registerTool(
		tool.name,
		{
			title: tool.title,
			description: tool.description,
			inputSchema: tool.input,
			annotations: {
				title: tool.title,
				readOnlyHint: !tool.writes,
				destructiveHint: tool.destructive ?? false,
				openWorldHint: false,
			},
		},
		async (input, { mcpReq }): Promise<CallToolResult> => {
			try {
				const { text, picture } = await tool.run(input, createContext(mcpReq.signal));
				const content: CallToolResult['content'] = [{ type: 'text', text }];
				if (picture) {
					content.push({
						type: 'image',
						data: Buffer.from(picture).toString('base64'),
						mimeType: 'image/png',
					});
				}
				return { content };
			} catch (error) {
				return {
					isError: true,
					content: [{ type: 'text', text: explain(error, tool, logger) }],
				};
			}
		},
	);
}

function registerCharts(
	server: McpServer,
	{ charts, publicUrl }: Pick<ToolContext, 'charts' | 'publicUrl'>,
): void {
	server.registerResource(
		'chart',
		new ResourceTemplate('chart://charts/{id}', {
			list: async () => ({
				resources: charts.list({}).map((chart) => ({
					uri: `chart://charts/${chart.id}`,
					name: chart.title,
					mimeType: 'text/plain',
				})),
			}),
		}),
		{ title: 'Chart', description: 'A chart as a list of its shapes and lines' },
		async (uri, { id }) => ({
			contents: [
				{
					uri: uri.href,
					mimeType: 'text/plain',
					text: outlineChart(openChart({ charts }, id as Id), publicUrl),
				},
			],
		}),
	);
}

export function createMcpEndpoint(options: McpEndpointOptions): McpEndpoint {
	const { charts, access, pictures, publicUrl, logger } = options;
	const resource = new URL('/mcp', publicUrl);

	// Naming a scope here would make apps ask for that one alone, so the owner could never allow more.
	const gate = requireBearerAuth({
		resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource),
		expectedResource: resource,
		verifier: {
			async verifyAccessToken(token): Promise<AuthInfo> {
				const caller = access.verifyBearer(token);
				if (!caller) throw new OAuthError(OAuthErrorCode.InvalidToken, 'Unknown or expired token');
				return {
					token,
					clientId: caller.clientId,
					scopes: caller.scope === 'write' ? ['read', 'write'] : ['read'],
					expiresAt: caller.expiresAt,
					resource,
					extra: { actor: caller.actor },
				};
			},
		},
	});

	const handler = createMcpHandler(({ authInfo }) => {
		const server = new McpServer(
			{ name: 'chart', title: 'Chart', version: runningVersion },
			{ instructions: instructionsFor(runningVersion) },
		);
		const createContext = (signal: AbortSignal): ToolContext => ({
			charts,
			publicUrl,
			version: runningVersion,
			drawPicture: (page, options) => drawPicture(pictures, page, options, signal),
			actor: (authInfo?.extra?.actor as Actor | undefined) ?? { kind: 'agent', name: 'Agent' },
		});
		const canWrite = authInfo?.scopes.includes('write') ?? false;
		for (const tool of Tools) {
			if (canWrite || !tool.writes) registerTool(server, tool, createContext, logger);
		}
		registerCharts(server, { charts, publicUrl });
		return server;
	});

	const admit = async (request: Request): Promise<AuthInfo | Response> =>
		hostHeaderValidationResponse(request, [resource.hostname]) ??
		originValidationResponse(request, [resource.hostname, ...agentOrigins]) ??
		(await gate(request));

	return {
		async refuse(request) {
			const admitted = await admit(request);
			return admitted instanceof Response ? admitted : null;
		},
		async fetch(request) {
			const admitted = await admit(request);
			return admitted instanceof Response
				? admitted
				: handler.fetch(request, { authInfo: admitted });
		},
		close: () => handler.close(),
	};
}
