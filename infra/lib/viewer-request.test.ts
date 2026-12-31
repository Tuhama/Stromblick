import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { appPage, asFunctionCode, withoutApiPrefix } from "./viewer-request";

describe("appPage", () => {
  it.each(["/", "/explain", "/explorer/does-not-exist", "/tomorrow/", "/v1.2/page"])(
    "sends %s to the app",
    (path) => {
      expect(appPage(path)).toBe("/index.html");
    },
  );

  it.each(["/index.html", "/assets/index-CEO2m9qp.js", "/favicon.ico", "/robots.txt"])(
    "leaves the file %s alone",
    (path) => {
      expect(appPage(path)).toBe(path);
    },
  );
});

describe("withoutApiPrefix", () => {
  it.each([
    ["/api/status", "/status"],
    ["/api/series/load/readings", "/series/load/readings"],
    ["/api/", "/"],
    // Only the first one goes.
    ["/api/api/status", "/api/status"],
    ["/apiary", "/apiary"],
  ])("turns %s into %s", (path, expected) => {
    expect(withoutApiPrefix(path)).toBe(expected);
  });
});

describe("asFunctionCode", () => {
  // Runs the text that CloudFront gets, in an empty context: no Node, nothing from this file.
  const run = (code: string, request: object): unknown =>
    runInNewContext(`${code}\nJSON.stringify(handler(${JSON.stringify({ request })}))`);

  it("changes the path and keeps the rest of the request", () => {
    const request = { method: "GET", uri: "/explain", querystring: { lang: { value: "de" } } };
    expect(run(asFunctionCode(appPage), request)).toBe(
      JSON.stringify({ ...request, uri: "/index.html" }),
    );
  });

  it("works for the API function too", () => {
    expect(run(asFunctionCode(withoutApiPrefix), { uri: "/api/status" })).toBe(
      JSON.stringify({ uri: "/status" }),
    );
  });
});
