# Chart

A private diagram editor in the style of Lucidchart, made for AWS and Google Cloud architecture. One owner signs in with a password. Agents read and draw the same charts over MCP, and what they change shows up live.

> [!IMPORTANT]
> **This repository is AI generated.** Claude wrote the code, the tests and the documentation, working through Claude Code. A human chose what to build and tried the result, but has not reviewed every line. Check it yourself before you rely on it.

| Folder               | What it is                                                             |
| -------------------- | ---------------------------------------------------------------------- |
| `apps/web`           | The pages and the editor, in React                                     |
| `apps/api`           | The API, sign-in, the MCP server and the SQLite database               |
| `packages/catalogue` | Every shape, with the official AWS and Google Cloud icons              |
| `packages/diagram`   | How a chart is stored, changed, routed and drawn, and its file formats |
| `packages/contract`  | The request and response shapes both sides share                       |

## Run it in development

You need Node 24.7 or newer.

```sh
npm ci
npm run set-password
npm run dev
```

Open <http://localhost:5174>. The database is created at `data/chart.db`, with a backup each night in `data/backups`.

| Command                | Does                                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| `npm run check`        | Lint, types and unit tests                                                                                  |
| `npm run test:e2e`     | Browser tests on the real build. Needs `npx playwright install chromium` once                               |
| `npm run build`        | Checks types, then builds both apps                                                                         |
| `npm run set-password` | Sets a new password and signs out every browser. Add `-- --disconnect-agents` to remove tokens and apps too |

Docker uses the same `data` folder, so stop one before you start the other.

## Connect an agent

**Claude Code:** make a token in Settings, then run the command it gives you. Without a token, this does the same through the browser:

```sh
claude mcp add --scope user --transport http chart http://localhost:5174/mcp
```

Then run `/mcp` in Claude Code, choose `chart` and approve it in the browser.

**Claude on the web:** open Customize, then Connectors, and add a custom connector with the address of your Chart followed by `/mcp`. This needs Chart to be hosted, because Claude cannot reach your own machine.

A token or app can be limited to looking. Remove either in Settings to cut it off at once.

## Files

| Format      | Import | Export |
| ----------- | ------ | ------ |
| draw.io     | Yes    |        |
| Mermaid     | Yes    | Yes    |
| PNG and SVG |        | Yes    |
| JSON        | Yes    | Yes    |

JSON holds everything in a chart. The others keep what the format can say.

## Self-host it

You need Docker with the Compose plugin, and something in front that adds HTTPS, such as a Cloudflare tunnel.

1. Run `cp .env.example .env`. Set `PUBLIC_URL` to the address you will open, and `TRUST_PROXY=true` if every request comes through Cloudflare.
2. Make the data folder with `mkdir -p data`. Set `APP_UID` and `APP_GID` if `id -u` and `id -g` do not print 1000.
3. Run `docker compose up -d --build`.
4. Run `docker compose exec chart node dist/setPassword.js` and choose a password.
5. Point the tunnel at `http://localhost:8788`.

The port only listens on the machine itself. Leave it that way: with `TRUST_PROXY=true`, anyone who could reach it directly could pretend to come from another address and get past the limit on password guesses.

## Licence

The code is under the [MIT licence](LICENSE). These parts are not covered by it:

- **Icons and logos** belong to Amazon Web Services, Google and the other companies they stand for. [Where they come from and their terms](packages/catalogue/icons/README.md).
- **IBM Plex Sans** is under the [SIL Open Font License](packages/diagram/fonts/LICENSE.txt).

Chart is not made, sponsored or endorsed by any of those companies.

---

Built with 💻 by 🤖 + Gabriel Guimaraes
