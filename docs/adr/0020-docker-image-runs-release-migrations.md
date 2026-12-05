# 0020. Ship the API as a Docker image that runs the migrations at release

- Status: Accepted
- Date: 2026-12-05
- Issue: #57

## Context

The API runs on Railway. Before a new version starts serving traffic, the database must have the
migrations of that version. The tool that applies them is the Prisma CLI, so the CLI has to be
somewhere the release step can reach it. The monorepo also makes a plain build awkward: the API
imports `@stromblick/shared`, which has no build step, and the Prisma client is generated TypeScript
(ADR 0016). The decision was made while the API was deployed; this record writes it down
afterwards.

## Decision

We build the API as a Docker image from `apps/api/Dockerfile`, built from the repository root, in two
stages:

- **Build stage**: install the pnpm version from `package.json`, run `pnpm fetch` from the lockfile
  alone (this layer stays cached until the lockfile changes), install with `--frozen-lockfile`, build
  with tsdown, then collect `dist/`, `prisma/` and the production dependencies with
  `pnpm deploy --prod --ignore-scripts`. The scripts are skipped because the Prisma client is already
  bundled into `dist/`.
- **Runtime stage**: `node:26-alpine` with OpenSSL (Prisma's migration engine needs it), the
  collected folder, `NODE_ENV=production`, the unprivileged `node` user, and
  `CMD ["node", "dist/index.js"]`. The image runs `prisma --version` once while it is built, so the
  migration engine is already inside and a release does not have to download it.

`prisma` is therefore a production dependency of `apps/api` on purpose. Before each release,
`prisma migrate deploy` runs from this image, with `MIGRATE_DATABASE_URL` (ADR 0019).

## Alternatives considered

- **Run the migrations when the API starts**: this would not need the CLI in the image at release
  time, but every start (and every restart) would try to change the schema, and a failed migration
  would look like a crashed API.
- **Run the migrations from a laptop or from CI**: production credentials would have to live outside
  the host, and a migration could be applied for a version that is not the one being deployed.
- **No Docker, let the platform build the code**: the monorepo build (shared package, generated
  client, tsdown config) would depend on the platform's defaults instead of a file we control.

## Consequences

The image carries the Prisma CLI and its engine, so it is larger than an image with only the API.
The CLI version must match the client (ADR 0018). A release step that fails stops the release, which
is the point. The image runs as a non-root user. `.dockerignore` keeps `.env` files, the generated
client and `node_modules` out of the build, so the image never contains a local secret. The first build
after a lockfile change is slow; later builds reuse the cached download layer.
