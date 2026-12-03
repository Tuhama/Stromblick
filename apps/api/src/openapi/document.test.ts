import { Ajv2020 } from "ajv/dist/2020.js";
import { validate } from "@scalar/openapi-parser";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { Point } from "@stromblick/shared";
import { buildOpenApiDocument } from "./document";
import { testApp } from "./test-support";

/** The document as a client sees it: plain JSON, read without trusting its shape. */
const document: unknown = JSON.parse(JSON.stringify(buildOpenApiDocument()));

function isRecord(value: unknown): value is Record<string, unknown> {
  return (typeof value === "object" || typeof value === "function") && value !== null;
}

function dig(value: unknown, ...keys: string[]): unknown {
  let current = value;
  for (const key of keys) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

/** "METHOD /path" for every route the app registers, found by walking Express's routers. */
function registeredRoutes(app: unknown): string[] {
  const found = new Set<string>();
  const walk = (layers: unknown) => {
    if (!Array.isArray(layers)) return;
    for (const layer of layers) {
      if (!isRecord(layer)) continue;
      const route = layer.route;
      if (isRecord(route) && typeof route.path === "string" && isRecord(route.methods)) {
        for (const method of Object.keys(route.methods)) {
          found.add(`${method.toUpperCase()} ${route.path.replace(/:(\w+)/g, "{$1}")}`);
        }
      }
      walk(dig(layer, "handle", "stack"));
    }
  };
  walk(dig(app, "router", "stack"));
  return [...found].sort();
}

/** "METHOD /path" for every operation the document describes. */
function documentedRoutes(): string[] {
  const paths = dig(document, "paths");
  if (!isRecord(paths)) return [];
  return Object.entries(paths)
    .flatMap(([path, item]) =>
      isRecord(item) ? Object.keys(item).map((method) => `${method.toUpperCase()} ${path}`) : [],
    )
    .sort();
}

/** Checks a body against the schema the document gives for one response or request body. */
function validator(...location: string[]) {
  const schema = dig(document, ...location, "schema");
  if (!isRecord(schema)) throw new Error(`No schema at ${location.join(" > ")}`);
  const ajv = new Ajv2020({ strict: false });
  // `$ref`s point into #/components, so the schema is checked inside a copy of the document.
  return ajv.compile({ ...schema, components: dig(document, "components") });
}

const response = (path: string, status: string, type = "application/json") => [
  "paths",
  path,
  "get",
  "responses",
  status,
  "content",
  type,
];

// Routes that exist but are not part of the public description, and why.
const LEFT_OUT = new Set([
  "POST /ingest", // called by the timer and one workflow, with a secret
  "GET /openapi.json", // the description itself
  "GET /docs", // the page that shows it
]);

describe("the OpenAPI document", () => {
  it("is a valid OpenAPI 3.1 description", async () => {
    const result = await validate(JSON.stringify(buildOpenApiDocument()));
    expect(result.errors ?? []).toEqual([]);
    expect(result.valid).toBe(true);
    expect(dig(document, "openapi")).toBe("3.1.0");
  });

  it("describes every route the app has, and no route it lacks", () => {
    const registered = registeredRoutes(testApp()).filter((route) => !LEFT_OUT.has(route));
    expect(registered.length).toBeGreaterThan(0);
    expect(documentedRoutes()).toEqual(registered);
  });

  it("does not describe POST /ingest", () => {
    expect(documentedRoutes()).not.toContain("POST /ingest");
  });
});

describe("the documented schemas against the real routes", () => {
  const points: Point[] = [
    [Date.parse("2026-11-05T23:00:00Z"), 98.5],
    [Date.parse("2026-11-05T23:15:00Z"), -3.2],
  ];
  const app = testApp(() => Promise.resolve(points));

  const cases: [string, string][] = [
    ["/health", "/health"],
    ["/status", "/status"],
    ["/series", "/series"],
    ["/series/{key}/readings", "/series/price-day-ahead/readings?from=2026-11-06&to=2026-11-06"],
    ["/tomorrow", "/tomorrow"],
  ];

  it.each(cases)("%s answers as documented", async (path, url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(200);
    const check = validator(...response(path, "200"));
    expect(check(res.body), JSON.stringify(check.errors)).toBe(true);
  });

  it("documents 'prices not published yet' and 'published' of /tomorrow", async () => {
    const check = validator(...response("/tomorrow", "200"));
    const empty = await request(testApp()).get("/tomorrow");
    expect(empty.body).toMatchObject({ status: "not-published" });
    expect(check(empty.body), JSON.stringify(check.errors)).toBe(true);

    const day = Date.parse("2026-11-23T23:00:00Z");
    const full = Array.from({ length: 96 }, (_, i): Point => [day + i * 900_000, 80 + (i % 7)]);
    const published = await request(testApp(() => Promise.resolve(full))).get("/tomorrow");
    expect(published.body).toMatchObject({ status: "published", complete: true });
    expect(check(published.body), JSON.stringify(check.errors)).toBe(true);
  });

  it.each([
    ["/series/unknown-series/readings?from=2026-11-06&to=2026-11-06", "404"],
    ["/series/price-day-ahead/readings?from=2026-11-07&to=2026-11-06", "400"],
  ])("%s answers with the documented problem details", async (url, status) => {
    const res = await request(app).get(url);
    expect(String(res.status)).toBe(status);
    const check = validator(
      ...response("/series/{key}/readings", status, "application/problem+json"),
    );
    expect(check(res.body), JSON.stringify(check.errors)).toBe(true);
  });

  it("rejects a response that breaks the schema (the check can fail)", () => {
    const check = validator(...response("/series", "200"));
    expect(check({ series: [{ key: "Not A Key" }] })).toBe(false);
  });

  it("accepts the documented request and every kind of stream event of /assistant", () => {
    const body = validator(
      "paths",
      "/assistant",
      "post",
      "requestBody",
      "content",
      "application/json",
    );
    expect(body({ question: "What is the price now?" })).toBe(true);
    expect(body({ question: "And later?", history: [{ role: "user", text: "Hi" }] })).toBe(true);
    expect(body({ history: [] })).toBe(false);

    const event = validator(
      "paths",
      "/assistant",
      "post",
      "responses",
      "200",
      "content",
      "text/event-stream",
    );
    for (const sample of [
      { type: "text", text: "Hello" },
      { type: "tool", name: "get_readings" },
      { type: "done", truncated: false },
      { type: "error", code: "rate_limited" },
    ]) {
      expect(event(sample), JSON.stringify(sample)).toBe(true);
    }
    expect(event({ type: "error", code: "nope" })).toBe(false);
  });
});
