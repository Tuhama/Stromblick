import type { APIResponse } from "@playwright/test";
import type { z } from "zod";

/** The headers that belong to the contract. Date, ETag or a request ID change on every call. */
const CONTRACT_HEADERS = ["content-type", "cache-control"] as const;

/** Fields that differ on every call, so a snapshot must not hold them. */
const VOLATILE_FIELDS = new Set(["requestId"]);

function withoutVolatile(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutVolatile);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !VOLATILE_FIELDS.has(key))
        .map(([key, inner]) => [key, withoutVolatile(inner)]),
    );
  }
  return value;
}

/**
 * Checks an answer against its shared schema (the contract: its shape) and turns status, contract
 * headers and body into text for `toMatchSnapshot` (the regression check: its values).
 * Throws when the body breaks the schema, so a shape error reads as one and not as a diff.
 */
export async function snapshotOf(response: APIResponse, schema: z.ZodType): Promise<string> {
  const body: unknown = await response.json();
  schema.parse(body);
  const headers = Object.fromEntries(
    CONTRACT_HEADERS.map((name) => [name, response.headers()[name] ?? null]),
  );
  const text = JSON.stringify(
    { status: response.status(), headers, body: withoutVolatile(body) },
    null,
    2,
  );
  return `${onePointPerLine(text)}\n`;
}

/** Writes each [time, value] point on one line, so a diff shows which points changed. */
function onePointPerLine(json: string): string {
  return json.replace(/\[\s+(-?[\d.e+-]+),\s+(-?[\d.e+-]+)\s+\]/g, "[$1, $2]");
}
