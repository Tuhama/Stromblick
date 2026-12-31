/*
 * The two CloudFront Functions of the site. CloudFront runs them on every request, before it looks
 * in its cache. They are plain functions here, so the tests can call them, and `asFunctionCode`
 * turns their source into what CloudFront runs.
 *
 * CloudFront's JavaScript runtime 2.0 is not Node: no imports, and only part of the newer syntax.
 * So each function stands on its own, takes the request's path, and uses basic JavaScript only.
 */

/** A path without a file extension, like /explain, is a page of the app: it gets index.html. */
export function appPage(path: string): string {
  const file = path.slice(path.lastIndexOf("/") + 1);
  return file.includes(".") ? path : "/index.html";
}

/** The API's own routes have no /api in front: /api/status becomes /status. */
export function withoutApiPrefix(path: string): string {
  return path.replace(/^\/api(?=\/)/, "");
}

/** The code for CloudFront, which calls a function named `handler` with the request's event. */
export function asFunctionCode(rewrite: (path: string) => string): string {
  return `var rewrite = ${rewrite.toString()};
function handler(event) {
  event.request.uri = rewrite(event.request.uri);
  return event.request;
}`;
}
