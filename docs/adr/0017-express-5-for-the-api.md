# 0017. Build the API on Express 5

- Status: Accepted
- Date: 2026-12-04
- Issue: #57

## Context

The API is a small set of JSON routes, one streaming route (the assistant, ADR 0009), and a few
middleware (logging, security headers, CORS, rate limit, error handler). It needs a server library
with a large ecosystem and types we can trust. Express 5 was released in October 2024. Its main
changes for us: a route handler that returns a rejected promise sends the error to the error
handler, and the path syntax moved to `path-to-regexp` 8, which removes the expressions that allowed
ReDoS attacks. The decision was made when the API was first built; this record writes it down
afterwards.

## Decision

We use Express 5 (`express@^5`, `@types/express@^5`) from the start, not Express 4. Route handlers
are `async` functions with no wrapper; a rejected promise reaches `createErrorHandler`, which
answers with problem details and the request ID. A handler uses its own `try`/`catch` only for
an answer that is not an error, such as the 503 of `/health`.

## Alternatives considered

- **Express 4**: more examples online, but it does not forward rejected promises, so every handler
  would need a wrapper such as `express-async-handler`, or the request hangs. It would be a
  migration later, for a project that is new.
- **Fastify or Hono**: faster, and they also have schema support. Our routes are few and the load
  is low, and the rest of the stack (pino-http, helmet, cors, express-rate-limit, Scalar's
  Express handler) is written for Express. Switching would replace code for no gain we need.

## Consequences

Handlers stay short, and a forgotten `catch` does not leave a request hanging. Many Express 4
answers online do not work here: Express 5 route paths need named wildcards (`/*splat`, not `*`),
and `req.query` can no longer be assigned to, so check the migration guide first. The packages
around Express (helmet, CORS, rate limit, pino-http, Scalar's handler) have to support version 5;
that was true when this was written.
