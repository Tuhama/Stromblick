# 0016. Bundle the API into one file with tsdown

- Status: Superseded by [0022](0022-bundle-the-api-with-vite.md)
- Date: 2026-12-04
- Issue: #57

## Context

The API is TypeScript and runs as plain JavaScript in a Docker image (`apps/api/Dockerfile`). It imports `@stromblick/shared`, an internal package that has no build step: it
exports TypeScript source. The Prisma client is generated into `apps/api/src/generated/prisma`, also
as TypeScript. Whatever builds the API has to turn all of that into code Node can run, and the
image should hold as little as possible. The decision was made when the API was first built; this
record writes it down afterwards.

## Decision

We build the API with `tsdown`. `apps/api/tsdown.config.ts` takes `src/index.ts` and writes one ES
module, `dist/index.js`, for Node. `@stromblick/shared` is always bundled in
(`deps.alwaysBundle`), so the shared source is compiled into the file; the generated Prisma client
is bundled with it. Other dependencies stay outside the bundle and are installed in the image by
`pnpm deploy --prod`. No type declarations are written (`dts: false`): nobody imports the API as a
library. tsdown only transpiles; type checking stays with `tsc` (`pnpm typecheck`).

## Alternatives considered

- **`tsc` alone**: it checks types and can write JavaScript, but it does not bundle. The shared
  package would need its own build step and import paths that point at its output.
- **`tsup`**: the usual choice before tsdown. Its own README now says it is no longer actively
  maintained and points to tsdown, which keeps most of its options.
- **Run the TypeScript with `tsx` in production**: no build, but the image would carry `tsx`, all
  the sources and every workspace package, and would compile at every start.
- **Vite's server mode (SSR build)**: the web app already uses Vite, and Vite 8 can build for Node,
  so this would remove one tool. It was not compared when the API was first built, and it has not
  been tested yet. Open questions: does it keep `dist/index.js` as a plain Node entry, does it
  bundle `@stromblick/shared` and the generated Prisma client, and does the Docker image still
  start. This is a spike after the v0.1.0 tag (issue #157). If the config stays short, a new
  ADR will supersede this one; if not, the result will be added here.

## Consequences

The image holds `dist/`, the Prisma folder and production dependencies, which keeps it small. A new
workspace package that the API imports must be added to `alwaysBundle`, or the image starts with a
missing module. tsdown is still before version 1.0, and its 0.23 line removed options kept from
tsup, so a minor update can break the build. Dependabot raises it in a group with the other build
tools, with a waiting period, and the build runs in CI and in the Docker build. The end-to-end API
entry (ADR 0013) is not part of this bundle on purpose: only `src/index.ts` is.
