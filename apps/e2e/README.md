# End-to-end tests

Playwright and axe, in Chromium, against the built web app. See
[ADR 0013](../../docs/adr/0013-end-to-end-tests-against-a-test-only-api-entry.md) for why it is built
this way.

## What runs

- `server/web.ts` serves `apps/web/dist` with the headers and rewrites from `apps/web/vercel.json`.
  `/api` goes to the test API.
- `apps/api/src/e2e/server.ts` is the test API: seeded Postgres, a fake model, a fixed clock. It
  never calls SMARD or Gemini.
- `support/test.ts` adds two fixtures to every test: the clock (page and API both stand at
  18 March 2026, 11:30 Berlin time) and a guard that fails the test on a CSP violation, a console
  error or warning, or an uncaught exception.

## Run it

You need a database and a Chromium. The database is emptied by the run, so the server only accepts a
database on localhost whose name ends in `_e2e` or `_test`.

```bash
docker compose exec db createdb -U stromblick stromblick_e2e
DATABASE_URL=postgresql://stromblick:stromblick@localhost:5432/stromblick_e2e pnpm --filter @stromblick/api exec prisma migrate deploy
pnpm --filter @stromblick/e2e exec playwright install chromium
pnpm e2e            # builds the web app, then runs the tests
```

- `E2E_DATABASE_URL` points the run at another database.
- `E2E_CHROME_PATH` uses an installed Chrome instead of the Playwright download.
- `pnpm --filter @stromblick/e2e e2e:ui` opens the Playwright UI. Build the web app first.
- A failed run leaves `playwright-report/` and `test-results/` (both ignored by git).

## Regression snapshots

Three kinds of test compare today's answers with committed baselines. See
[ADR 0023](../../docs/adr/0023-regression-snapshots-before-the-aws-move.md).

| Test                       | Compares                                                       | Baselines                             |
| -------------------------- | -------------------------------------------------------------- | ------------------------------------- |
| `tests/visual.spec.ts`     | Every page: light/dark, EN/DE, desktop/phone (48 screenshots)  | `tests/visual.spec.ts-snapshots/`     |
| `tests/api.spec.ts`        | API answers through `/api`: status, headers, body, edge cases  | `tests/api.spec.ts-snapshots/`        |
| `tests/deployment.spec.ts` | A real deployment: page headers, asset caching, past-week data | `tests/deployment.spec.ts-snapshots/` |

### Visual: always in the Docker browser

Screenshots differ between Windows, macOS and Linux, so they are only taken by the browser in
Playwright's Docker image, here and in CI. Without it the visual tests are skipped.

```bash
pnpm --filter @stromblick/e2e visual:browser            # terminal 1: keeps running (needs Docker)
E2E_VISUAL_BROWSER_WS=ws://127.0.0.1:3333/ pnpm e2e     # terminal 2: everything, visual included
E2E_VISUAL_BROWSER_WS=ws://127.0.0.1:3333/ pnpm --filter @stromblick/e2e visual   # visual only
```

The tolerance (`playwright.config.ts`) is strict: `maxDiffPixels: 1`. Ten runs of all 48 screenshots
showed no difference at all, so any difference is a real change.

### Updating a baseline

After an intended change, write new baselines and read them before committing:

```bash
E2E_VISUAL_BROWSER_WS=ws://127.0.0.1:3333/ pnpm --filter @stromblick/e2e visual --update-snapshots
pnpm --filter @stromblick/e2e e2e api --update-snapshots
```

Commit them in the same pull request as the change, so the reviewer sees the images and JSON that
changed. A golden file is only worth something if someone checked that it was right.

### Deployment check

Read-only requests against a deployment, compared with golden files made from Vercel + Railway.
No local server starts. Run it before and after a move to another host: the failed checks are the
list of what the move changed.

```bash
E2E_DEPLOYMENT_URL=https://stromblick-de.vercel.app pnpm --filter @stromblick/e2e exec playwright test --project deployment
```

Expected after the move to AWS: the Content Security Policy differs (it names the API's host). Known
gaps the AWS setup should close: hashed assets are not cached as `immutable`, and
`X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` are missing. Update the baseline
on purpose once the new values are the intended ones.

## Lighthouse

Lighthouse CI (`lighthouserc.json`, workflow `.github/workflows/lighthouse.yml`) tests the same
built app on every pull request: the overview, Tomorrow and the Explorer, three runs each, with the
median run counted. `server/stack.ts` starts the test API and the web server for it.

| Check                                            | Limit              | On a miss |
| ------------------------------------------------ | ------------------ | --------- |
| Performance                                      | 0.85               | fails     |
| Accessibility, Best practices                    | 0.95               | fails     |
| SEO                                              | 0.90               | fails     |
| Largest Contentful Paint, Layout shift, Blocking | 2.5 s, 0.1, 200 ms | warns     |

```bash
pnpm --filter @stromblick/web build
pnpm --filter @stromblick/e2e lighthouse    # needs the same database and a Chrome as above
```

- Reports (HTML and JSON) are written to `.lighthouseci/` (ignored by git). CI uploads them as an
  artifact and prints a table in the job summary. Nothing is sent to an outside service.
- Scores come from a CI runner under load, so they vary by a few points. Change a limit only after
  looking at several runs.
- **Known gap:** the test API's data is fixed at 18 March 2026, but Chrome keeps the real date
  here (the Playwright clock does not apply), so some pages show their "no recent data" state.
  Accessibility, best practices and SEO are not affected; the performance numbers are a lower bound
  on the work of a page with data.
- Lighthouse runs on this machine's network and CPU, not on a phone: it uses the desktop preset.

## Rules for tests

- A test that expects a console message or error calls `allowConsole(pattern)`. Nothing else is
  allowed to write one.
- Use the fixed dates from `clock.facts` (`today`, `tomorrow`, `holeDay`), not the real date.
- The React Router warning about a missing `HydrateFallback` is shown once per page load. It is
  tested in the web app's own tests, not here.

## Accessibility (axe)

`tests/axe.spec.ts` checks all pages, with the data tables open, in light and dark, English and
German, at 1280 and 375 px width. It uses the WCAG 2.0, 2.1 and 2.2 A and AA tags and best practices.
On the overview it also checks that `color-contrast` and `scrollable-region-focusable` are among the
rules that passed, so an empty result cannot mean the rule did not run.

**Known gap:** axe reads the DOM. Text that ECharts draws on a canvas (axis labels, legend, labels
on the bars) has no DOM, so its contrast is not checked here. The chart colors come from the same
tokens as the page, and each chart offers its values as text and as a table, which axe does check.
Check the canvas text by eye after a change to the chart theme.
