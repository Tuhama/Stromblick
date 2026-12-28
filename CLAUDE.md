# Stromblick

Live dashboard of the German electricity market, built on Bundesnetzagentur SMARD data.
pnpm + Turborepo monorepo:

- apps/web: Vite + React + TypeScript (single-page app)
- apps/api: Express + TypeScript, bundled with Vite (server build)
- packages/shared: Zod schemas and types used by both apps (internal package, no build step)
- infra: AWS CDK app (TypeScript); describes the AWS resources, deploys only by hand for now

## Commands (from the repo root)

- pnpm dev: web (port 5173) and api (port 3001) together
- pnpm lint | pnpm format | pnpm typecheck | pnpm test | pnpm build
- pnpm --filter @stromblick/web size: bundle budget (brotli sizes of the built files; run after `pnpm build`). CI fails when it is exceeded. Raise a limit in apps/web/.size-limit.json only in a PR that says why.
- pnpm --filter @stromblick/infra synth: check the CDK app; needs no AWS credentials. Never run `cdk bootstrap` or `cdk deploy` without asking.
- One package only: pnpm --filter @stromblick/<web|api|shared|infra> <script>

## Architecture rules

- The web app never calls SMARD or the database. It only talks to apps/api.
- Only apps/api/src/smard talks to SMARD.
- Every data shape that crosses web <-> api is a Zod schema in packages/shared. Never redefine it locally.
- Validate at the edges: env vars at startup, SMARD responses on arrival, API responses before sending.
- Long ranges are downsampled by the API; never send raw 15-minute series to charts.
- All user-facing text goes through i18n (EN and DE).

## Code rules

- TypeScript strict. No `any`, no non-null assertions (`!`), no `@ts-ignore`. Narrow with checks instead.
- Don't disable ESLint rules inline. If a rule seems wrong, stop and explain why.
- Every behavior change comes with tests. Tests never call SMARD live; use recorded fixtures.

## Workflow

- Use plan mode for any change touching more than 3 files.
- One issue = one branch = one PR. Conventional Commits (feat:, fix:, chore:, ci:, docs:, test:).
- Done means pnpm lint, typecheck, test and build all pass.
- Never read or edit .env files (only .env.example). Never push without asking.
- A pull request that makes a significant decision adds a record in docs/adr (see docs/adr/README.md).

## Setup details (intentional, don't "fix")

- The root `typescript` is the 6.x compatibility package for typescript-eslint; packages use TypeScript 7 for tsc.
- pnpm blocks dependency install scripts; approvals live in pnpm-workspace.yaml.
- apps/api dev uses `node --watch --import tsx`, not `tsx watch`. On Windows, `tsx watch` hangs
  silently at startup when its stdin is an open pipe, which is how Turborepo runs tasks.
- `prisma` is a production dependency of apps/api on purpose: the Docker image runs `prisma migrate deploy` before each release.
- In production the API uses DATABASE_URL (sslmode=verify-full); the Prisma CLI uses MIGRATE_DATABASE_URL (sslmode=require).

## How to work with the owner

- Small steps: one issue = one branch (`gh issue develop <N> --checkout`) = one PR. Small Conventional Commits with the tests in the same commit.
- Every PR title is a Conventional Commit and the body ends with `Closes #N` (squash merge).
- Before finishing a step run: pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
- Check current versions and docs before recommending a library or an API. Say what you tested and what you could not test.
- A significant decision gets an ADR in the same PR (docs/adr).
- Times are Europe/Berlin and labelled on the page. User-facing text exists in EN and DE.
