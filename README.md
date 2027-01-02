# Stromblick

[![CI](https://github.com/Tuhama/stromblick/actions/workflows/ci.yml/badge.svg)](https://github.com/Tuhama/stromblick/actions/workflows/ci.yml)

A live dashboard of Germany's electricity market: 15-minute day-ahead prices, the generation mix,
tomorrow's cheapest hours and AI explanations, built on the Bundesnetzagentur's
[SMARD](https://www.smard.de) open data.

**Live:** https://stromblick-de.vercel.app · **API docs:** [/docs](https://stromblickapi-production.up.railway.app/docs)

![Stromblick: the overview, tomorrow's cheapest hours and a question to the assistant](docs/images/demo.gif)

## What it does

| Page             | What you see                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| **Overview**     | Today's generation mix, the renewable share and how fresh the data is                                     |
| **Tomorrow**     | Tomorrow's day-ahead prices in 15-minute steps, with the cheapest and the most expensive window           |
| **Explorer**     | Any series over a day, week, month or year, with the lowest, highest and average value, shareable by link |
| **Ask the data** | A chat box: ask about the market in plain words, and the answer comes from the same data as the charts    |

![Overview](docs/images/overview.png)
![Tomorrow](docs/images/tomorrow.png)
![Explorer](docs/images/explorer.png)
![Ask the data](docs/images/explain.png)

The site is in English and German, with a light and a dark theme. Every chart has a table view, and
all times are in German time (CET).

## Quality checks

- **Tests:** unit and API tests, plus browser tests with axe accessibility checks (`apps/e2e`)
- **Lighthouse** runs on every pull request, with minimum scores for performance, accessibility,
  best practices and SEO
- **Strict Content Security Policy** with no inline code ([ADR 0012](docs/adr/0012-enforce-a-strict-content-security-policy.md))
- **Error reporting** with Sentry for the web app and the API, with a scrubber
  ([ADR 0014](docs/adr/0014-report-errors-to-sentry-with-a-scrubber.md))
- **OpenAPI docs** at `/docs` on the API, built from the shared schemas
  ([ADR 0015](docs/adr/0015-openapi-from-the-shared-schemas.md))
- **Legal notice and privacy notice** in English and German

## Architecture

```mermaid
flowchart LR
  smard[SMARD API] --> api
  browser[Browser] --> web[Web app<br/>React on Vercel]
  web -- "/api" --> api[API<br/>Express on Railway]
  api --> db[(Postgres<br/>Neon, Frankfurt)]
  api -- "assistant only" --> gemini[Gemini API]
```

Data flows one way: the API ingests SMARD's data into Postgres, and the web app only talks to the
API. The browser never calls SMARD.

- **`apps/web`**: React 19, Vite, React Router, Tailwind CSS, i18next
- **`apps/api`**: Express 5, Prisma 7, Zod, Pino; shipped as a Docker image
- **`packages/shared`**: the Zod schemas both apps use, so they can't disagree on data shapes
- **`infra`**: AWS CDK app for the move to AWS; so far the sign-in for GitHub Actions and the web hosting
  ([ADR 0025](docs/adr/0025-host-on-aws-with-cdk.md))
- **Tooling**: pnpm workspaces, Turborepo, TypeScript (strict), ESLint, Prettier, Vitest, Storybook,
  Playwright and axe, size-limit, Sentry, GitHub Actions

## Key decisions

Each decision has a short record in [`docs/adr`](docs/adr): what was chosen, why, and what it costs.

- **A database, not a live API call.** The API ingests SMARD's data into Postgres. A year of
  15-minute prices is about 35,000 points per series, so Postgres aggregates them per hour or per
  day, and a response never holds more than 1,000 points
  ([ADR 0002](docs/adr/0002-aggregate-readings-in-postgres.md)).
- **The ingest runs on a timer inside the API.** GitHub's scheduler started only 5 of 41 hourly
  slots in a test, so the data was up to 11 hours old
  ([ADR 0004](docs/adr/0004-ingest-timer-inside-the-api.md)).
- **ECharts on a canvas**, imported part by part and loaded lazily, with at most 800 points drawn
  per series, so a year of data does not freeze the page
  ([ADR 0006](docs/adr/0006-echarts-for-charts.md)).
- **Grounded AI.** The model only asks for read-only tools, and our code runs them against our own
  data ([ADR 0008](docs/adr/0008-gemini-behind-a-neutral-llm-interface.md),
  [0009](docs/adr/0009-stream-assistant-answers-directly-from-the-api.md)).
- **The cheapest windows are computed in the API**, in one tested function, and sent with the
  prices. Before the prices are out, the API answers `not-published`, which is a normal state and
  not an error ([ADR 0010](docs/adr/0010-compute-cheapest-windows-in-the-api.md)).
- **Browser tests run against the built app and a test-only API entry** with fixed data and a fake
  model, so a test never calls SMARD or Gemini, and they run under the real Content Security Policy
  ([ADR 0013](docs/adr/0013-end-to-end-tests-against-a-test-only-api-entry.md)).
- **One shared set of schemas** feeds the API, the web app and the OpenAPI document.

## The AI assistant

"Ask the data" has a chat box. A visitor asks a question in plain words, and the API answers it by
asking Gemini, which can only use three read-only tools (list the series, read a time range, read
the ingest status). The tools run against Stromblick's own database, and the answer streams back to
the browser word by word.

- **The model only asks, our code runs.** The tools are read-only and their arguments are validated.
  Every answer is capped (tool calls, question and history size, output length).
- **Cost is limited in layers.** There is a limit per visitor, one for the whole site, and a shared
  budget of model calls per minute and per day. It runs on a Google project with billing enabled, so
  all use is a Paid Service (ADR 0011).
- **The provider can change.** The API talks to the model through its own small interface, and
  Gemini is one adapter behind it.
- **Streaming goes straight to the API.** In production the browser calls the API's own address
  (`VITE_CHAT_API_URL`), because streaming through the Vercel rewrite is not verified.

The reasons are in [ADR 0007](docs/adr/0007-rate-limit-by-client-address-in-memory.md),
[0008](docs/adr/0008-gemini-behind-a-neutral-llm-interface.md) and
[0009](docs/adr/0009-stream-assistant-answers-directly-from-the-api.md). As a Paid Service,
Google does not use prompts to improve its products, and the page says so next to the input.

## Run it locally

You need Node 26, pnpm 12 and Docker.

```bash
pnpm install
docker compose up -d --wait
cp apps/api/.env.example apps/api/.env
```

In `apps/api/.env`, set `INGEST_SECRET` to any 32 or more characters (`openssl rand -hex 32`). Then
create the tables, load some data and start both apps:

```bash
pnpm --filter @stromblick/api exec prisma migrate deploy
pnpm --filter @stromblick/api backfill --months 1
pnpm dev
```

The web app runs on http://localhost:5173 and the API on http://localhost:3001.

Error reporting (Sentry, [ADR 0014](docs/adr/0014-report-errors-to-sentry-with-a-scrubber.md)) is off
unless `SENTRY_DSN` (API) or `VITE_SENTRY_DSN` (web, production build) is set, so nothing is sent
from development, tests or CI.

The assistant is off until the API has a key. To try it, put a free key from
[Google AI Studio](https://aistudio.google.com/apikey) in `apps/api/.env` as `GEMINI_API_KEY` and
restart. Without a key the API answers the assistant with 503, and the page says it is switched off.

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

The database tests need their own database and skip themselves without it:

```bash
docker compose exec db createdb -U stromblick stromblick_test
DATABASE_URL=postgresql://stromblick:stromblick@localhost:5432/stromblick_test pnpm --filter @stromblick/api exec prisma migrate deploy
```

The browser tests (Playwright and axe, in `apps/e2e`) are not part of `pnpm test`. They need their own
database as well, and a Chromium. See [apps/e2e/README.md](apps/e2e/README.md):

```bash
docker compose exec db createdb -U stromblick stromblick_e2e
DATABASE_URL=postgresql://stromblick:stromblick@localhost:5432/stromblick_e2e pnpm --filter @stromblick/api exec prisma migrate deploy
pnpm --filter @stromblick/e2e exec playwright install chromium
pnpm e2e
```

## How this project is built

Stromblick is built with AI, deliberately and in the open.

- **Claude writes the code; I direct the work.** I set the scope, choose between the options and
  trade-offs it proposes, and decide what gets built and what doesn't. The reasons are recorded in
  [`docs/adr`](docs/adr).
- **Nothing is merged unread.** I apply every change by hand, in small steps, so I understand what
  is in the repository. Each change goes through an issue, a pull request and CI (formatting, lint,
  strict type checks, tests and a build) before it reaches `main`.
- **Generated code is verified, not trusted.** Each change is built and tested twice: by Claude in
  a sandbox before I see it, and by me locally before I commit. The tests ship with the code.
- **The AI works inside guardrails.** [`CLAUDE.md`](CLAUDE.md) sets the conventions, and
  [`.claude/settings.json`](.claude/settings.json) with its hooks limits what Claude Code may run
  and keeps it away from secrets.

My part is the engineering judgment: direction, review and ownership.

## Deliberately not built

| Item                         | Decision     | Reason                                                    |
| ---------------------------- | ------------ | --------------------------------------------------------- |
| Visual regression tests      | Later (v0.2) | Storybook first; add screenshots once the UI settles      |
| Authentication               | Skipped      | No user data; it adds risk without showing anything new   |
| Feature flags                | Skipped      | One developer and small releases; PR previews do the job  |
| Microservices and Kubernetes | Skipped      | One API is the right size; more would be over-engineering |
| Multi-region                 | Skipped      | German data and German users; Frankfurt is enough         |

## Data and license

Data: Bundesnetzagentur | SMARD.de, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Code: [MIT](LICENSE).
