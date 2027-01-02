# 0021. Reach the API through a Vercel rewrite on the site's own origin

- Status: Superseded by [0026](0026-serve-the-web-app-from-s3-and-cloudfront.md)
- Date: 2026-12-05
- Issue: #57

## Context

The web app is a static single-page app on Vercel, and the API runs on Railway (ADR 0007 describes
how the API sees traffic from the site). The web app only talks to the API (see `CLAUDE.md`). The browser has to
reach the API somehow, and the Content Security Policy (ADR 0012) limits where it may connect. The
decision was made while the site was deployed; this record writes it down afterwards.

## Decision

`apps/web/vercel.json` has two rewrites:

- `/api/:path*` goes to the Railway address, so the browser calls `/api/...` on the site's own origin.
  In development the Vite proxy does the same for `http://localhost:3001`.
- Every other path goes to `/index.html`, so the single-page app handles its own routes.

Two things do not use the rewrite. The assistant streams its answer straight from Railway
(`VITE_CHAT_API_URL`, ADR 0009), and Sentry reports go to Sentry (ADR 0014). Both addresses are in
`connect-src` of the policy in the same file, and a test fails if the policy and the rewrite
disagree (ADR 0012).

## Alternatives considered

- **Call Railway from the browser for every request**: no rewrite, but the API address would be built
  into the bundle for every route, every route would need CORS, and the policy would always have to
  list the API origin. The assistant already does this for its one route.
- **A proxy in Vercel functions**: more code to write, test and pay for, for something a rewrite does
  with two lines.
- **A custom domain in front of both**: the cleanest long term, but a domain and DNS work that the
  project did not need at the start. It may come back with the AWS work (#103 to #109).

## Consequences

The Railway address is written by hand in `vercel.json` (twice, in the rewrite and in the policy),
and in the Vercel setting `VITE_CHAT_API_URL`. Changing the API's address means editing the file and
deploying the site. For rewritten traffic the API sees Vercel's address, not the visitor's, so the
rate limit on the data routes is a cap on the whole site (ADR 0007) and a per-visitor limit needs the
direct route (ADR 0009). Streaming through the rewrite has not been verified. Vercel caches
`GET /status` for 60 seconds, so many requests never reach the API.
