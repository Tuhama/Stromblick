import request from "supertest";
import { describe, expect, it } from "vitest";
import { docsPolicy } from "./docs-router";
import { testApp } from "./test-support";

const app = testApp();

function nonceOf(policy: string): string {
  const match = /'nonce-([^']+)'/.exec(policy);
  if (!match?.[1]) throw new Error(`No nonce in: ${policy}`);
  return match[1];
}

describe("GET /openapi.json", () => {
  it("serves the description as JSON", async () => {
    const res = await request(app).get("/openapi.json");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body).toMatchObject({ openapi: "3.1.0", info: { title: "Stromblick API" } });
    expect(res.headers["cache-control"]).toBe("public, max-age=3600");
  });
});

describe("GET /docs", () => {
  it("serves a page that loads the description from this API", async () => {
    const res = await request(app).get("/docs");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
    expect(res.text).toContain("/openapi.json");
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("allows only scripts with this response's nonce and the viewer's CDN", async () => {
    const res = await request(app).get("/docs");
    const policy = String(res.headers["content-security-policy"]);
    const nonce = nonceOf(policy);

    expect(policy).toContain("script-src 'nonce-" + nonce + "' https://cdn.jsdelivr.net;");
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    // Every script tag on the page carries the nonce, so none is blocked by it.
    const tags = res.text.match(/<script\b[^>]*>/gi) ?? [];
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) expect(tag).toContain(`nonce="${nonce}"`);
  });

  it("uses a new nonce for every response", async () => {
    const first = await request(app).get("/docs");
    const second = await request(app).get("/docs");
    expect(nonceOf(String(first.headers["content-security-policy"]))).not.toBe(
      nonceOf(String(second.headers["content-security-policy"])),
    );
  });

  it("leaves the strict policy on every other route", async () => {
    for (const url of ["/health", "/openapi.json", "/series", "/does-not-exist"]) {
      const res = await request(app).get(url);
      const policy = String(res.headers["content-security-policy"]);
      expect(policy, url).toContain("default-src 'self'");
      expect(policy, url).not.toContain("jsdelivr");
    }
  });
});

describe("docsPolicy", () => {
  it("allows no script host except the CDN, and no inline script without the nonce", () => {
    const scripts = docsPolicy("abc")
      .split("; ")
      .find((part) => part.startsWith("script-src"));
    expect(scripts).toBe("script-src 'nonce-abc' https://cdn.jsdelivr.net");
    expect(docsPolicy("abc")).not.toMatch(/script-src[^;]*unsafe/);
  });
});
