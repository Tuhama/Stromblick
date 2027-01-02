# 0026. Serve the web app from S3 and CloudFront, with the API under the same address

- Status: Accepted
- Date: 2027-01-02
- Issue: #106

## Context

ADR 0025 moves the hosting to AWS, one step at a time. The web app is first: a folder of static files
that Vercel serves today. Vercel also does three things that the files alone do not: it answers every
page address with `index.html`, forwards `/api/*` to the API (ADR 0021), and sends the Content
Security Policy (ADR 0012). The new hosting has to do the same, while the API stays on Railway until
#107 and #108.

## Decision

We serve the built files from a private S3 bucket through CloudFront, defined in
`infra/lib/web-hosting.ts`. This replaces the Vercel rewrite of ADR 0021.

- **Access:** only our distribution can read the bucket. CloudFront signs its requests (origin access
  control), and the bucket policy names that one distribution.
- **Pages:** a CloudFront Function sends every path without a file extension to `/index.html`.
- **API:** `/api/*` goes to the API with caching off, and a second function removes `/api` from the
  path. The API's own security headers stay as they are.
- **Caching:** the pages use our own cache policy, which follows the `Cache-Control` header of each
  file. Files in `assets/` have a hash in their name and may be cached for a year. All others are sent
  with `no-cache`, so browsers and CloudFront ask for a new version every time.
- **Deployment:** `.github/workflows/deploy-web.yml` runs on every push to `main`. One job builds the
  app, a second one signs in to AWS and uploads it, `index.html` last. The role may write files to
  this bucket and clear this distribution's cache, nothing else. Changes to the AWS resources are
  still deployed by hand.
- **Assistant:** the browser still calls the API directly for answers (ADR 0009), so the site's
  address has to be in `CORS_ORIGINS` of the API.

## Alternatives considered

- **Custom error pages that answer 403 and 404 with `index.html`**: the usual recipe and no code, but
  they apply to the whole distribution. A 404 from the API would turn into the app's page.
- **Website hosting on the bucket**: has an error page of its own, but needs a public bucket and has no
  HTTPS between CloudFront and S3.
- **CloudFront's ready-made cache policies for the pages**: `CachingOptimized` keeps a file for at least
  a second, even with `no-cache`. `UseOriginCacheControlHeaders` passes the visitor's `Host` header on,
  and S3 then refuses the signed request. `CachingOptimized` is fine for `assets/`.
- **Deleting old files on each deployment**: keeps the bucket tidy, but a page that was opened before
  the deployment could no longer load its remaining parts.
- **Building and uploading in one job**: shorter, but the code of every npm package in the build would
  run where the AWS sign-in is possible.
- **The assistant through `/api/*`**: one address less, but the API would see CloudFront's address
  instead of the visitor's, and the limit per visitor would no longer work (ADR 0007).

## Consequences

- The browser still sees one site, and the web app needs no change.
- The Content Security Policy is written twice, in `vercel.json` and in `infra/`, for as long as Vercel
  serves the site. A test fails when they differ.
- Pages now also send `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy`. A
  `Permissions-Policy` is still missing.
- A missing file answers 403 and no longer the app's page with status 200. An error is easier to see.
- Vercel kept `GET /status` for 60 seconds; CloudFront does not, so more requests reach the API. For
  these the API sees CloudFront's addresses, so the rate limit still does not tell visitors apart.
- Old files add at most 1.5 MB per deployment to the bucket and are never removed automatically. A rule
  that deletes by age could also delete files that are still in use.
- Whether an answer streams through CloudFront has not been tested. Nothing depends on it today.
- The address is a CloudFront default domain. An own domain needs a certificate in us-east-1, which the
  region policy does not allow through CloudFormation yet (`docs/aws-setup.md`).
- Visitors stay on Vercel until the site is checked on CloudFront and the address is changed.
