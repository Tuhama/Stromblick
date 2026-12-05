# 0019. Use two Neon connection strings: one for the API, one for the Prisma CLI

- Status: Accepted
- Date: 2026-12-05
- Issue: #57

## Context

Two programs connect to the production database on Neon, and they read the `sslmode` part of a
connection string differently:

- The API connects through `@prisma/adapter-pg`, which uses node-postgres (`pg`). In `pg` 8,
  `sslmode=require` is treated as an alias for `verify-full`: the certificate and the host name are
  checked, and recent versions print a security warning that asks for an explicit mode, because the
  meaning is planned to change in a later major version. Neon itself
  recommends `verify-full`.
- The Prisma CLI runs `prisma migrate deploy` before each release (ADR 0020). Its documentation does
  not list `verify-full` (see the comment in `apps/api/prisma.config.ts`), and Neon hands out its URL
  with `sslmode=require`.

The decision was made while the API was deployed; this record writes it down afterwards.

## Decision

- The API reads `DATABASE_URL`, with `sslmode=verify-full`. `apps/api/src/env.ts` checks that it is
  a Postgres URL when the API starts.
- The Prisma CLI reads `MIGRATE_DATABASE_URL`, set in production only: the URL as Neon gives it,
  with `sslmode=require`. `apps/api/prisma.config.ts` uses
  `MIGRATE_DATABASE_URL ?? DATABASE_URL`, so on a developer machine and in CI one `DATABASE_URL`
  is enough.
- The API never reads `MIGRATE_DATABASE_URL`, and it is not part of the environment schema.

## Alternatives considered

- **One URL with `sslmode=require` for both**: the API would run on the `pg` alias and print its
  warning at every start, and node-postgres warns that the meaning of the word will change.
- **`uselibpqcompat=true&sslmode=require` for the API**: this gives the same meaning as `psql`, which
  encrypts but does not check the certificate. That is weaker than what Neon recommends.
- **One URL with `sslmode=verify-full` for both**: simplest, but the Prisma CLI does not document the
  value. We have not tested it, so we kept the documented value for the CLI.

## Consequences

Production has two secrets for the same database. When the password or the endpoint changes, both
must change together, or the API and the release migration will talk to different databases (or one
of them fails). If `MIGRATE_DATABASE_URL` is missing in production, the CLI falls back to
`DATABASE_URL` and uses `verify-full`, which may or may not work. Revisit if the Prisma CLI documents
`verify-full`: one URL would then be enough.
