# 0018. Stay on Prisma 7 until a deliberate move to Prisma 8

- Status: Accepted
- Date: 2026-12-04
- Issue: #57

## Context

The API reads and writes Postgres with Prisma. We use the Prisma 7 way of working: the
`prisma-client` generator writes the client into `apps/api/src/generated/prisma`, the connection
goes through the driver adapter `@prisma/adapter-pg`, and `prisma.config.ts` holds the schema path
and the database URL for the CLI. Prisma 8 is a new major version. Prisma's release notes of
2 October 2026 call it a release candidate that `prisma@latest` already installs, and say that
version 7 keeps getting fixes for 18 months after version 8 is generally available. Prisma's own
pages describe version 8 as a rebuild: a TypeScript runtime, contract-based data models and a new
query API (for example `.take()` and `.skip()` became `.limit()` and `.offset()`). The decision
was made when the API was first built; this record writes it down afterwards.

## Decision

We stay on Prisma 7. `prisma`, `@prisma/client` and `@prisma/adapter-pg` take one version range
(`^7`) from the pnpm catalog in `pnpm-workspace.yaml`, and Dependabot ignores major updates of
`prisma` and `@prisma/*`. Minor and patch updates of version 7 arrive as normal pull requests. A
move to Prisma 8 is its own issue, with its own record, started on purpose.

## Alternatives considered

- **Move to Prisma 8 now**: new projects are pointed to it, but while it is a release candidate it
  can still change between candidates. The data layer is small, but the move needs a changed schema,
  config and queries, and tests first.
- **Let Dependabot propose the major update**: the pull request would be green or red by chance,
  and a rewrite is not a routine bump.
- **Another data layer (Drizzle, Kysely, plain SQL)**: possible, but the readings queries are
  already raw SQL where it matters (ADR 0002); the rest is simple. The work would buy little now.

## Consequences

No surprise major version reaches `main`. We must follow Prisma 7's end of support: the date comes
from the day version 8 becomes generally available, plus 18 months. A security fix may arrive only
for version 7 in the meantime, and some transitive packages lag behind: Prisma 7.10.1 pins `effect`
3.20.0, so `pnpm-workspace.yaml` overrides it to a fixed version, to be removed when Prisma ships
the fix. `prisma` stays a production dependency of the API on purpose, because the Docker image
runs `prisma migrate deploy` before each release. Before the move, check Prisma's release status
page again, because the facts above change with each release.
