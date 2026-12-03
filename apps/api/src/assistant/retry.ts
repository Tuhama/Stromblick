import type { Logger } from "pino";
import { LlmError, type LlmClient, type LlmEvent, type LlmRequest } from "./llm-client";

export interface RetryOptions {
  logger: Logger;
  /** How long to wait before the second attempt. Tests set it to 0. */
  pauseMs?: number;
}

/** Waits `ms`, or less when the visitor leaves in the meantime. */
function pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(finish, ms);
    function finish() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", finish);
      resolve();
    }
    signal?.addEventListener("abort", finish, { once: true });
  });
}

/**
 * Wraps a model so a model call that fails with `unavailable` (Google's 503, 408 or another 5xx) is
 * tried one more time. Only while nothing has been passed on: once a piece of text or a tool call
 * has gone out, a second attempt would repeat it, so the error goes through as it is. A second
 * failure goes through unchanged too, so the visitor sees the same notice as without a retry.
 *
 * Wrap the budgeted model (`withRetry(withBudget(llm, budget))`), so the retry is a model request
 * like any other and counts against the shared budget.
 */
export function withRetry(llm: LlmClient, { logger, pauseMs = 1000 }: RetryOptions): LlmClient {
  return {
    async *stream(request: LlmRequest): AsyncGenerator<LlmEvent> {
      let passedOn = false;
      for (let attempt = 1; ; attempt += 1) {
        try {
          // `stream` may also throw at once instead of failing on the first event (the budget does).
          for await (const event of llm.stream(request)) {
            if (event.type !== "end") passedOn = true;
            yield event;
          }
          return;
        } catch (err) {
          const retry =
            attempt === 1 &&
            !passedOn &&
            err instanceof LlmError &&
            err.kind === "unavailable" &&
            request.signal?.aborted !== true;
          if (!retry) throw err;
          // Only the kind is logged, never the question or the provider's message.
          logger.warn({ kind: err.kind }, "Retrying the model call");
          await pause(pauseMs, request.signal);
          if (request.signal?.aborted === true) throw err;
        }
      }
    },
  };
}
