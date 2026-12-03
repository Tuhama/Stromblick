# 0015. Describe the API with OpenAPI built from the shared schemas

- Status: Accepted
- Date: 2026-12-03
- Issue: #27

## Context

The API had no description a stranger could read. The shapes of its answers already exist as Zod
schemas in `packages/shared`, and the API checks every answer against them before it sends it. A
second, hand-written description would drift from them. The API also sets a strict Content
Security Policy with helmet (no outside scripts, no inline code), and a page that shows the
description needs a viewer that runs JavaScript.

## Decision

- **The description is built from the shared schemas** with `zod-openapi` (OpenAPI 3.1, Zod 4's own
  `toJSONSchema` underneath). Only the paths, their texts and their status codes are written in
  `apps/api/src/openapi/document.ts`; no data shape is written twice. `.meta({ id })` gives a
  schema a name in the document and returns a copy, so the shared schemas stay plain.
- **Two routes:** `GET /openapi.json` (built once at start-up) and `GET /docs`, a page made by
  `@scalar/express-api-reference` that loads the Scalar viewer from `cdn.jsdelivr.net`. Both sit
  behind the general rate limiter.
- **`/docs` has its own Content Security Policy**, set in the route and replacing helmet's. Scripts
  need a nonce that is new for every response, or must come from that one CDN host. There is no
  `unsafe-inline` for scripts, `default-src` is `none`, and the page cannot be framed. Styles may
  be inline, because the viewer adds its own. Every other route, including `/openapi.json`, keeps
  helmet's strict policy. Telemetry of the viewer is switched off.
- **`POST /ingest` is not described.** It is called by the timer and one workflow, with a secret.
- **Tests keep the description true:** it is valid OpenAPI 3.1; every route the app registers is
  described and every described route exists (found by walking Express's routers); real answers of
  every documented route validate against the JSON Schema in the document; the policy of `/docs`
  has the nonce and the other routes do not get it.

## Alternatives considered

- **`@asteasolutions/zod-to-openapi`.** Also built on Zod 4. It needs a registry that routes are
  registered with, which is more setup for the same result.
- **No library, `z.toJSONSchema()` and hand-written paths.** No new dependency, but we would write
  the parts a library already types: parameters, request bodies and response maps.
- **Serve the viewer ourselves.** Removes the third-party script, but the viewer's bundle would
  have to be part of the Docker image and updated with it.
- **JSON only.** Safest, but it is not a page a visitor can read or try out.
- **Swagger UI or Redoc.** Heavier (Swagger UI is about 13 MB on disk) and no better for a read-only
  reference.

## Consequences

- The docs page depends on one outside host (jsDelivr) and on a viewer version that is not pinned.
  If the CDN is down, `/openapi.json` still works. A pinned version can be set with Scalar's `cdn`
  option if an update ever breaks the page.
- Two runtime dependencies for the API (`zod-openapi`, `@scalar/express-api-reference`, the second
  with many small packages) and two for tests (`@scalar/openapi-parser`, `ajv`).
- A new route has to be added to the description, or the test that compares it with the app fails.
  That is the point, and also a small cost for every new route.
- Constraints that Zod can check but JSON Schema cannot say (points in ascending time order,
  `from` not after `to`) are not in the description. The texts of the operations say so.
- `info.version` is a constant that is raised by hand with the release tag.
