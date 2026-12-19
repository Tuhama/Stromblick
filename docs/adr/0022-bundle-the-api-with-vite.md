# 0022. Bundle the API with Vite's server build

- Status: Accepted
- Date: 2026-12-19
- Issue: #157
- Supersedes: [0016](0016-bundle-the-api-with-tsdown.md)

## Context

ADR 0016 bundles the API with tsdown. tsdown is still before version 1.0, and its 0.23 line
already removed options, so a minor update can break the API build. The web app is built with Vite
8, which can also build for Node. ADR 0016 named that as an untested alternative, and issue #157
set the rule: switch if the Vite config stays short.

The spike on 19 December 2026 built `apps/api` with `vite build` (Vite 8.4.2) and compared it with
tsdown 0.23.10. Both run on Rolldown, and the results were the same:

- `dist/index.js` started on its own and answered `/health`, `/status`, `/tomorrow` and
  `/openapi.json` against the local Postgres.
- `@stromblick/shared` and the generated Prisma client were bundled. The bundle imports the same
  18 outside modules as the tsdown one (packages and `node:` built-ins), nothing else.
- The Docker image (`apps/api/Dockerfile`, unchanged) built, ran `prisma migrate deploy` against an
  empty database, then started and answered `/health`. It was the same size as the tsdown image.
- Bundle: 94.9 kB (tsdown 95.1 kB). Build: about 0.6 s with either tool.
- Config: two options (`build.ssr`, `ssr.noExternal`) instead of seven.

## Decision

We build the API with Vite's server build. `apps/api/vite.config.ts` takes `src/index.ts` and
writes `dist/index.js` for Node. Packages from `node_modules` stay outside the bundle, as before,
and `@stromblick/shared` is bundled. tsdown is removed.

## Alternatives considered

- **Keep tsdown** (ADR 0016): it works, but it is a pre-1.0 tool used only by the API, and it
  needs the shared package listed in `alwaysBundle`.
- **`tsc` alone, `tsup`, or `tsx` in production**: rejected in ADR 0016 for the same reasons.

## Consequences

One build tool for both apps, updated together in Dependabot's build-and-test group, and the API
build follows Vite's major versions. Vite bundles linked workspace packages by default, so a new
workspace package the API imports is bundled without a config change; `ssr.noExternal` names the
shared package so this holds even if pnpm stops linking it. Vite documents its server build for
server-side rendering, and its server API is being reworked (the Environment API), so a major Vite
update needs the build, the image check and the end-to-end tests before it lands. `pnpm dev` and
the tests are unchanged: they run the TypeScript with `tsx` and Vitest.
