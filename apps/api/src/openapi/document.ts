import { z } from "zod";
import { createDocument } from "zod-openapi";
import {
  AssistantRequest,
  AssistantStreamEvent,
  HealthResponse,
  ProblemDetails,
  ReadingsQuery,
  ReadingsResponse,
  SeriesKey,
  SeriesListResponse,
  StatusResponse,
  TomorrowResponse,
} from "@stromblick/shared";

/** Follows the release tag. The version of the API's contract, not of the package. */
const API_VERSION = "0.1.0";

// `.meta({ id })` makes a schema a named component, so the document refers to it instead of
// repeating it. It returns a copy; the shared schemas themselves are not changed.
const Problem = ProblemDetails.meta({ id: "ProblemDetails" });
const Health = HealthResponse.meta({ id: "HealthResponse" });
const Status = StatusResponse.meta({ id: "StatusResponse" });
const SeriesList = SeriesListResponse.meta({ id: "SeriesListResponse" });
const Readings = ReadingsResponse.meta({ id: "ReadingsResponse" });
const Tomorrow = TomorrowResponse.meta({ id: "TomorrowResponse" });
const AssistantBody = AssistantRequest.meta({ id: "AssistantRequest" });
const AssistantEvent = AssistantStreamEvent.meta({ id: "AssistantStreamEvent" });

const PROBLEM_JSON = "application/problem+json";

/** Every error response of the API has this shape, whatever the status. */
function problem(description: string) {
  return { description, content: { [PROBLEM_JSON]: { schema: Problem } } };
}

const tooManyRequests = {
  description:
    "Too many requests from this address. Wait for the time in the Retry-After header, in seconds.",
  headers: z.object({
    "Retry-After": z.string().meta({ description: "Seconds to wait before the next try." }),
  }),
  content: { [PROBLEM_JSON]: { schema: Problem } },
};

const serverError = problem("Something went wrong on our side. The body carries a request ID.");

/**
 * The OpenAPI 3.1 description of the public API, built from the schemas in packages/shared: the
 * ones the API checks its answers against and the web app reads them with. POST /ingest is left
 * out on purpose: only the timer and one workflow call it, with a secret.
 */
export function buildOpenApiDocument() {
  return createDocument({
    openapi: "3.1.0",
    info: {
      title: "Stromblick API",
      version: API_VERSION,
      description: [
        "Readings of the German electricity market, taken from the Bundesnetzagentur's SMARD",
        "service and stored by Stromblick. Times are Unix epoch milliseconds (UTC); calendar",
        "days are days in Europe/Berlin. Every error is an RFC 9457 problem details document.",
        "Each client address may make 300 requests a minute; after that the API answers 429.",
      ].join(" "),
    },
    externalDocs: {
      description: "Source code and architecture decisions",
      url: "https://github.com/Tuhama/Stromblick",
    },
    // A relative address: the page that shows these docs is served by the API itself.
    servers: [{ url: "/" }],
    tags: [
      { name: "Data", description: "Series and their readings." },
      { name: "Status", description: "Whether the service and its data are up to date." },
      { name: "Assistant", description: "Questions about the data, answered by an AI model." },
    ],
    paths: {
      "/health": {
        get: {
          tags: ["Status"],
          operationId: "getHealth",
          summary: "Is the API up?",
          description:
            "Checks that the API runs and the database answers. Never answered with 429, so a platform health check can use it.",
          responses: {
            "200": {
              description: "The API and the database are up.",
              content: { "application/json": { schema: Health } },
            },
            "503": problem("The database does not answer."),
          },
        },
      },
      "/status": {
        get: {
          tags: ["Status"],
          operationId: "getStatus",
          summary: "How fresh is the data?",
          description:
            "When the data was last updated and when each series has its newest reading. May be up to a minute old.",
          responses: {
            "200": {
              description: "The state of the data.",
              content: { "application/json": { schema: Status } },
            },
            "429": tooManyRequests,
            "500": serverError,
          },
        },
      },
      "/series": {
        get: {
          tags: ["Data"],
          operationId: "listSeries",
          summary: "List the series",
          description: "Every series the dashboard can show, with names in English and German.",
          responses: {
            "200": {
              description: "The available series.",
              content: { "application/json": { schema: SeriesList } },
            },
            "429": tooManyRequests,
          },
        },
      },
      "/series/{key}/readings": {
        get: {
          tags: ["Data"],
          operationId: "getReadings",
          summary: "Read one series over a range",
          description: [
            "The points of one series between two calendar days (both included), already",
            "downsampled. Without `resolution` the API picks the finest one that keeps the answer",
            "small. A range that is too long for the resolution asked for is a 400.",
            "Each point is `[start of the interval in epoch milliseconds, value]`.",
          ].join(" "),
          requestParams: {
            path: z.object({
              key: SeriesKey.meta({
                description: "The key of a series from GET /series.",
                examples: ["price-day-ahead"],
              }),
            }),
            query: ReadingsQuery,
          },
          responses: {
            "200": {
              description: "The readings.",
              content: { "application/json": { schema: Readings } },
            },
            "400": problem("The range is not valid, or too long for the resolution."),
            "404": problem("There is no series with this key."),
            "429": tooManyRequests,
            "500": serverError,
          },
        },
      },
      "/tomorrow": {
        get: {
          tags: ["Data"],
          operationId: "getTomorrow",
          summary: "Tomorrow's day-ahead prices",
          description: [
            "The prices for the next calendar day in Europe/Berlin and the cheapest and most",
            "expensive windows of one to four hours. They are published around noon; before that",
            "the answer has `status: not-published`, which is an answer and not an error.",
          ].join(" "),
          responses: {
            "200": {
              description: "Tomorrow's prices, or the news that there are none yet.",
              content: { "application/json": { schema: Tomorrow } },
            },
            "429": tooManyRequests,
            "500": serverError,
          },
        },
      },
      "/assistant": {
        post: {
          tags: ["Assistant"],
          operationId: "askAssistant",
          summary: "Ask a question about the data",
          description: [
            "Answers one question as a stream of server-sent events. Each event is one `data:`",
            "line with a JSON document. A mistake in the request, a visitor over their limit and a",
            "used-up shared budget are answered before the stream starts, with a normal error",
            "response. A failure after that is sent as an `error` event. The client keeps the",
            "conversation and sends it back as `history`.",
          ].join(" "),
          requestBody: {
            required: true,
            content: { "application/json": { schema: AssistantBody } },
          },
          responses: {
            "200": {
              description: "The answer, as server-sent events.",
              content: { "text/event-stream": { schema: AssistantEvent } },
            },
            "400": problem("The body is not valid, or the question or history is too long."),
            "429": tooManyRequests,
            "503": problem("The assistant is switched off."),
          },
        },
      },
    },
  });
}
