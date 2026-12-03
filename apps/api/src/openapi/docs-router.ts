import { randomBytes } from "node:crypto";
import { Router } from "express";
import { Scalar } from "@scalar/express-api-reference";
import { buildOpenApiDocument } from "./document";

/** The only outside host the docs page loads anything from: the Scalar viewer's script. */
const SCALAR_CDN = "https://cdn.jsdelivr.net";

/**
 * The policy of the docs page, which replaces the strict one helmet sets on every other route.
 * Scripts need the nonce of this response or must come from the CDN; there are no other
 * inline scripts, no frames and no forms. Styles may be inline, because the viewer adds its own.
 */
export function docsPolicy(nonce: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' ${SCALAR_CDN}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join("; ");
}

/** GET /openapi.json, the description of the API, and GET /docs, a page that shows it. */
export function docsRouter() {
  const router = Router();
  // The description only changes with a deploy, so it is built once.
  const document = buildOpenApiDocument();

  router.get("/openapi.json", (_req, res) => {
    res.set("Cache-Control", "public, max-age=3600");
    res.json(document);
  });

  router.get<never, string>("/docs", (req, res, next) => {
    // A new nonce for every response, so a script an attacker injects cannot guess it.
    const nonce = randomBytes(16).toString("base64");
    res.set({ "Content-Security-Policy": docsPolicy(nonce), "Cache-Control": "no-store" });
    Scalar({
      url: "/openapi.json",
      pageTitle: "Stromblick API",
      nonce,
      telemetry: false,
    })(req, res, next);
  });

  return router;
}
