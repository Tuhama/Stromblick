# Stromblick web app

The React single-page app of [Stromblick](../../README.md): the overview, tomorrow's prices, the
explorer, the AI assistant and the legal pages, in English and German, light and dark.

It only talks to the API in `apps/api`. It never calls SMARD or the database. Every data shape
that crosses between the two comes from `packages/shared`.

## Run it

From the repository root, `pnpm dev` starts this app (http://localhost:5173) and the API together.
The Vite dev server forwards `/api` to http://localhost:3001. To work on this package alone, use
`pnpm --filter @stromblick/web <script>`.

| Script            | What it does                                                        |
| ----------------- | ------------------------------------------------------------------- |
| `dev`             | Starts the Vite dev server                                          |
| `build`           | Type-checks, then builds into `dist/`                               |
| `size`            | Checks the bundle budgets in `.size-limit.json` (run `build` first) |
| `test`            | Runs the Vitest component and unit tests (jsdom)                    |
| `typecheck`       | Runs `tsc -b`                                                       |
| `storybook`       | Starts Storybook on http://localhost:6006                           |
| `build-storybook` | Builds Storybook as static files                                    |

The browser tests live in `apps/e2e` and run the built app. See its README.

## Structure

| Folder              | Contents                                                                   |
| ------------------- | -------------------------------------------------------------------------- |
| `src/api`           | The typed API client and the TanStack Query hooks                          |
| `src/features`      | One folder per page: overview, tomorrow, explorer, explain, legal          |
| `src/charts`        | ECharts components (loaded lazily) and their data-table fallbacks          |
| `src/layout`        | The app shell: header, footer, page frame                                  |
| `src/routes`        | Route table and the error page                                             |
| `src/errors`        | Error boundaries, so one broken feature does not blank the page            |
| `src/i18n`          | English and German texts. All user-facing text goes through here           |
| `src/theme`         | Design tokens and the light and dark theme                                 |
| `src/time`          | Europe/Berlin date and time helpers. Times on the page are labelled        |
| `src/observability` | Error reporting to Sentry (a separate file, loaded after the first render) |
| `src/security`      | Zod setup for the strict Content Security Policy                           |

## Environment variables

Both are optional. See `.env.example`.

- `VITE_CHAT_API_URL`: the API's own address, used only by the assistant's answer stream.
  Unset: `/api`.
- `VITE_SENTRY_DSN`: Sentry's address for this app. Used only by a production build.

## Rules that shape this app

- The Content Security Policy in `vercel.json` allows no inline code and no `eval`. A test keeps
  `connect-src` exact.
- The first download has a budget of 152 kB (brotli), checked by `size`. The chart code and the
  Sentry code load later.
- Charts always come with their values as a table, for keyboard and screen reader users.

The reasons are in [`docs/adr`](../../docs/adr).
