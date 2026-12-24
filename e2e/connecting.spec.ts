import { randomUUID } from 'node:crypto';
import {
	Client,
	type OAuthClientProvider,
	StreamableHTTPClientTransport,
	UnauthorizedError,
} from '@modelcontextprotocol/client';
import { expect, type Page, test } from '@playwright/test';
import { importMermaid } from './charts.ts';

const mcpAddress = new URL('http://localhost:8789/mcp');
/** Nothing listens here. The browser is stopped on its way and the code read from the address. */
const callback = 'http://localhost:8791/callback';

class TestApp implements OAuthClientProvider {
	readonly redirectUrl = callback;
	readonly clientMetadata = {
		client_name: 'Browser test app',
		redirect_uris: [callback],
		grant_types: ['authorization_code', 'refresh_token'],
		response_types: ['code'],
		token_endpoint_auth_method: 'none',
	};
	address: URL | undefined;
	private client: ReturnType<OAuthClientProvider['clientInformation']>;
	private kept: ReturnType<OAuthClientProvider['tokens']>;
	private verifier = '';
	private readonly secret = randomUUID();

	state(): string {
		return this.secret;
	}
	clientInformation(): typeof this.client {
		return this.client;
	}
	saveClientInformation(client: NonNullable<Awaited<typeof this.client>>): void {
		this.client = client;
	}
	tokens(): typeof this.kept {
		return this.kept;
	}
	saveTokens(tokens: NonNullable<Awaited<typeof this.kept>>): void {
		this.kept = tokens;
	}
	redirectToAuthorization(address: URL): void {
		this.address = address;
	}
	saveCodeVerifier(verifier: string): void {
		this.verifier = verifier;
	}
	codeVerifier(): string {
		return this.verifier;
	}
}

async function askToConnect(
	page: Page,
	answer: 'Allow' | 'Deny',
): Promise<{ app: TestApp; returned: URL; transport: StreamableHTTPClientTransport }> {
	const app = new TestApp();
	const transport = new StreamableHTTPClientTransport(mcpAddress, { authProvider: app });
	const first = new Client({ name: 'browser-test-app', version: '1.0.0' });
	await expect(first.connect(transport)).rejects.toThrow(UnauthorizedError);

	await page.route(`${callback}**`, (route) => route.fulfill({ body: 'Back in the app' }));
	await page.goto(app.address?.href ?? '');
	await expect(
		page.getByRole('heading', { name: 'Connect Browser test app to your charts?' }),
	).toBeVisible();
	await expect(page.getByText('localhost:8791')).toBeVisible();
	await page.getByRole('button', { name: answer }).click();
	await page.waitForURL(`${callback}**`);
	return { app, returned: new URL(page.url()), transport };
}

test('an app connects through the browser, works, and loses access when removed', async ({
	page,
}) => {
	const chart = await importMermaid(page.request, 'flowchart LR\n  a[Web] --> b[API]');
	const { app, returned, transport } = await askToConnect(page, 'Allow');
	expect(returned.searchParams.get('state')).toBe(app.state());
	await transport.finishAuth(returned.searchParams);

	const client = new Client({ name: 'browser-test-app', version: '1.0.0' });
	await client.connect(new StreamableHTTPClientTransport(mcpAddress, { authProvider: app }));
	const result = await client.callTool({
		name: 'edit_chart',
		arguments: {
			chartId: chart.id,
			addShapes: [{ shape: 'gcp.cloud-run', text: 'Worker' }],
			picture: false,
		},
	});
	expect(result.isError).toBeFalsy();

	await page.goto('/settings');
	const row = page.getByRole('listitem').filter({ hasText: 'Browser test app' }).first();
	await expect(row).toBeVisible();
	await row.getByRole('button').click();
	const confirm = page.getByRole('dialog');
	if (await confirm.isVisible())
		await confirm.getByRole('button', { name: /remove|disconnect/i }).click();
	await expect(row).toHaveCount(0);
	await expect(client.callTool({ name: 'list_charts', arguments: {} })).rejects.toThrow();
	await client.close();
});

test('an app that is denied gets no code', async ({ page }) => {
	const { returned } = await askToConnect(page, 'Deny');
	expect(returned.searchParams.get('error')).toBe('access_denied');
	expect(returned.searchParams.has('code')).toBe(false);
});
