# Chart

A private diagram editor in the style of Lucidchart, for AWS and Google Cloud architecture. One owner, behind a login. Agents read and edit the same charts over MCP, and their changes appear live in the open editor.

## Layout

```
packages/catalogue  Every shape: generated AWS, Google Cloud and brand icons, hand-written general shapes, search
packages/diagram    Chart model, operations, edits, geometry, line routing, text measuring, SVG renderer, Mermaid and draw.io. No browser or server code
packages/contract   Zod schemas for every request, response and live event
apps/api            Hono API on Node: login, charts, versions, sharing, layout, exports, OAuth, MCP. SQLite through Drizzle
apps/web            React app: sign-in, dashboard, editor, settings, shared view
e2e                 Browser tests of the real build
simulation          Random tests of whole sessions and pages, with fixed seeds
```

Dependencies point one way: catalogue, then diagram, then contract, then the two apps. The apps never import each other.

Inside the API, `routes` and `mcp` validate and respond, `services` hold the logic. No request or response objects in a service. Layout and pictures run in worker threads (`layoutWorker.ts`, `pictureWorker.ts`) with a time limit, so neither can hold up the server.

Inside the editor, `state/sync.ts` keeps the open chart equal to the server's, `state/editorStore.ts` adds undo, selection and previews, `canvas` handles the drawing area and `panels` everything around it.

## Commands

| Command                                             | Does                                                      |
| --------------------------------------------------- | --------------------------------------------------------- |
| `npm run set-password`                              | Sets the owner's password, and signs out every session    |
| `npm run dev`                                       | API on 8788 and web on 5174                               |
| `npm run check`                                     | Biome, type check, unit and random tests                  |
| `npm run test:e2e`                                  | Browser tests against a throwaway database                |
| `SEEDS=200-400 npx vitest run --project simulation` | Random tests with other seeds than the usual ones         |
| `npm run db:generate -w @chart/api`                 | New migration after a change to `schema.ts`               |
| `npm run build:icons -w @chart/catalogue`           | Rebuilds the icons and shape list from the official packs |
| `npm run build:metrics -w @chart/diagram`           | Rebuilds the text width table from the font files         |

## CI and releases

- Every pull request runs `Checks`, `Browser tests` and `Image` from `.github/workflows/ci.yml`. The rules on `main` ask for them by those names.
- release-please keeps a pull request open with the next version and changelog, worked out from the commits on `main`. Merging it makes the GitHub release. Its checks wait for "Approve workflows to run", because the built-in token cannot start them.
- A release tagged like `v1.2.3` pushes the image to `ghcr.io/<owner>/<repo>` as `1.2.3`, `1.2` and `latest`. A pre-release only gets its own version.
- The version of the product is the one in the root `package.json`. The workspaces are never published and stay at 0.1.0.
- Actions are pinned by commit, with the version in a comment.

## Rules that are easy to break

- Every change to a chart, from anywhere, is a function that returns a new document. `diffDocuments` turns it into operations. Never write operations by hand in the web app, and never mutate a document.
- One renderer draws everything. The editor turns `nodeScene` and `edgeScene` into React elements, exports turn the same primitives into an SVG string. Never draw a chart element any other way.
- A batch of changes that has been sent keeps its id and contents until the server answers. The id is how the server knows it already has it.
- Text is measured from a table built from the font files, never with the DOM, so lines wrap the same everywhere.
- Shape ids in the catalogue are stored in charts. Never rename or remove one.
- Style fields are missing unless the owner chose something, so a default can change with the theme.
- An agent's first change after anyone else's saves a version first.
- Everything needs a login except the routes listed in `apps/api/src/routes/publicRoutes.ts`, and a test holds that list to account.

## Conventions

- Tabs, single quotes, named exports, no `any`, `.ts` extensions in imports, Biome only.
- Exported constants, types and classes in PascalCase. Functions and local values in camelCase.
- British English in copy, comments and names: `colour`, `centre`.
- Errors are custom classes with `code` and, where someone will read it, `userMessage`.
- Comments only for a reason the code cannot show.
- npm blocks install scripts here, and nothing needs them.
- Commits and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org), such as `fix: keep pages in place`. AI co-author trailers are welcome.
