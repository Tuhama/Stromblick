# 0023. Pin pages and API answers with snapshots, drawn in one Docker browser

- Status: Accepted
- Date: 2026-12-19
- Issue: #187

## Context

The move from Vercel and Railway to AWS (#103 to #109) changes the hosting, the rewrites, the
headers and the caching, while the code stays the same. The functional e2e tests (ADR 0013) check
what we thought of. Nothing checked that a page still looks the same, that the API still gives the
same numbers, or that a new host sends the same headers.

A screenshot depends on the platform that draws it: Windows, macOS and Linux draw text with
different fonts and smoothing, so a baseline only fits the platform that made it. The live site
shows new data every 15 minutes, so a screenshot of it can never be a baseline.

## Decision

We add three kinds of snapshot to `apps/e2e`, each compared with a committed baseline:

- **Visual** (`tests/visual.spec.ts`): every page in light and dark, English and German, desktop and
  phone, on the seeded stack with the fixed clock. The browser always runs in Playwright's official
  Docker image (`server/visual-browser.ts`, the version read from `@playwright/test`), on a PC and
  in CI alike. Without it the visual tests are skipped, so no other platform can write a baseline.
  Tolerance: `threshold: 0.2`, `maxDiffPixels: 1`, after 10 runs of 48 screenshots showed no noise.
- **API** (`tests/api.spec.ts`): fixed requests through `/api` on the seeded stack. Each answer
  must fit its shared Zod schema and match a golden JSON file of status, `Content-Type`,
  `Cache-Control` and body.
- **Deployment** (`tests/deployment.spec.ts`): read-only requests against any URL in
  `E2E_DEPLOYMENT_URL`, with golden files made from the Vercel + Railway deployment. It compares
  only what is stable on a live site: page headers, the caching of a hashed asset, the series
  catalogue and readings of a week long past. `/status` is checked against its schema only.

## Alternatives considered

- **Baselines per platform** (Playwright's default `-win32`, `-linux` names): every change needs new
  images from every platform, and nobody has all of them.
- **Run the whole test suite in Docker**: the same pixels, but the API, the database and the web
  server would also have to run in the container. A remote browser keeps everything else as it is.
- **A hosted visual service** (Percy, Chromatic, Argos): review in a web UI, but an account, a cost
  and screenshots of the app sent to a third party, for a one-person project.
- **A looser tolerance (for example 1% of the pixels)**: hides a missing word on a long page. The
  measured noise is zero, so there is nothing to absorb.

## Consequences

- An intended UI change now also changes PNGs: run with `--update-snapshots` in the Docker browser
  and commit the images in the same pull request, where the reviewer sees them.
- Running the visual tests locally needs Docker and a second terminal for the browser.
- The deployment baseline records today's behaviour, gaps included: hashed assets are not cached as
  immutable, and `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` are missing.
  The AWS setup (#106) should fix them; the check then shows them as intended differences, and the
  baseline is updated on purpose. The CSP will differ too, because it names the API's host.
- A Playwright update moves the Docker image with it. Font or rendering changes in a new Chromium
  then show up as a visual diff in Dependabot's pull request, and need new baselines.
