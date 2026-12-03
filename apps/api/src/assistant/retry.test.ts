import { pino } from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LlmError, type LlmClient, type LlmEvent, type LlmRequest } from "./llm-client";
import { createModelBudget, withBudget } from "./model-budget";
import { withRetry } from "./retry";

const request: LlmRequest = { system: "", messages: [], tools: [], maxOutputTokens: 1 };

const unavailable = () => new LlmError("unavailable", "The model service is not available");
const end: LlmEvent = { type: "end", reason: "stop" };

/** One scripted model call: the events it streams, then how it fails (or not). */
interface Step {
  events?: LlmEvent[];
  /** Fails after the events, the way Gemini's errors arrive from inside the stream. */
  fail?: Error;
  /** Fails at once, before a stream exists, the way an empty budget does. */
  failAtOnce?: Error;
}

function scripted(steps: Step[]): LlmClient & { calls: () => number } {
  let calls = 0;
  return {
    calls: () => calls,
    stream() {
      const step = steps[calls];
      calls += 1;
      if (step === undefined) throw new Error("The fake model ran out of scripted calls");
      if (step.failAtOnce !== undefined) throw step.failAtOnce;
      return (async function* () {
        await Promise.resolve();
        for (const event of step.events ?? []) yield event;
        if (step.fail !== undefined) throw step.fail;
      })();
    },
  };
}

function logCapture() {
  const lines: Record<string, unknown>[] = [];
  const logger = pino(
    { level: "info" },
    {
      write(line: string) {
        lines.push(JSON.parse(line) as Record<string, unknown>);
      },
    },
  );
  return { logger, lines };
}

async function collect(llm: LlmClient, signal?: AbortSignal) {
  const events: LlmEvent[] = [];
  for await (const event of llm.stream(signal ? { ...request, signal } : request)) {
    events.push(event);
  }
  return events;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("withRetry", () => {
  it("tries once more when the first call fails before anything came back, and logs it", async () => {
    const { logger, lines } = logCapture();
    const model = scripted([
      { fail: unavailable() },
      { events: [{ type: "text", text: "Hello" }, end] },
    ]);
    const events = await collect(withRetry(model, { logger, pauseMs: 0 }));

    expect(events).toEqual([{ type: "text", text: "Hello" }, end]);
    expect(model.calls()).toBe(2);
    const retries = lines.filter((line) => line.msg === "Retrying the model call");
    expect(retries).toHaveLength(1);
    expect(retries[0]).toMatchObject({ level: 40, kind: "unavailable" });
  });

  it("also retries a call that fails at once, before a stream exists", async () => {
    const { logger } = logCapture();
    const model = scripted([{ failAtOnce: unavailable() }, { events: [end] }]);
    expect(await collect(withRetry(model, { logger, pauseMs: 0 }))).toEqual([end]);
    expect(model.calls()).toBe(2);
  });

  it("lets a second failure through unchanged, and does not try a third time", async () => {
    const { logger } = logCapture();
    const second = unavailable();
    const model = scripted([{ fail: unavailable() }, { fail: second }, { events: [end] }]);
    await expect(collect(withRetry(model, { logger, pauseMs: 0 }))).rejects.toBe(second);
    expect(model.calls()).toBe(2);
  });

  it("does not retry after text went out: that would repeat it", async () => {
    const { logger, lines } = logCapture();
    const failure = unavailable();
    const model = scripted([
      { events: [{ type: "text", text: "Hel" }], fail: failure },
      { events: [{ type: "text", text: "Hello" }, end] },
    ]);
    const seen: LlmEvent[] = [];
    await expect(
      (async () => {
        for await (const event of withRetry(model, { logger, pauseMs: 0 }).stream(request)) {
          seen.push(event);
        }
      })(),
    ).rejects.toBe(failure);

    expect(seen).toEqual([{ type: "text", text: "Hel" }]);
    expect(model.calls()).toBe(1);
    expect(lines.filter((line) => line.msg === "Retrying the model call")).toHaveLength(0);
  });

  it("does not retry after a tool call went out: the tool would run twice", async () => {
    const { logger } = logCapture();
    const model = scripted([
      {
        events: [{ type: "tool_call", call: { id: "c1", name: "get_value", args: {} } }],
        fail: unavailable(),
      },
      { events: [end] },
    ]);
    await expect(collect(withRetry(model, { logger, pauseMs: 0 }))).rejects.toBeInstanceOf(
      LlmError,
    );
    expect(model.calls()).toBe(1);
  });

  it.each([
    ["rate_limited", new LlmError("rate_limited", "x")],
    ["blocked", new LlmError("blocked", "x")],
    ["failed", new LlmError("failed", "x")],
    ["an unexpected error", new Error("boom")],
  ])("does not retry %s", async (_name, failure) => {
    const { logger } = logCapture();
    const model = scripted([{ fail: failure }, { events: [end] }]);
    await expect(collect(withRetry(model, { logger, pauseMs: 0 }))).rejects.toBe(failure);
    expect(model.calls()).toBe(1);
  });

  it("waits before the second attempt", async () => {
    vi.useFakeTimers();
    const { logger } = logCapture();
    const model = scripted([{ fail: unavailable() }, { events: [end] }]);
    const done = collect(withRetry(model, { logger, pauseMs: 1000 }));

    await vi.advanceTimersByTimeAsync(999);
    expect(model.calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await done).toEqual([end]);
    expect(model.calls()).toBe(2);
  });

  it("gives up at once when the visitor leaves during the pause", async () => {
    const { logger } = logCapture();
    const failure = unavailable();
    const model = scripted([{ fail: failure }, { events: [end] }]);
    const controller = new AbortController();
    // The pause starts after the first failure; a timer of 0 ms fires while it waits.
    setTimeout(() => {
      controller.abort();
    }, 0);

    await expect(
      collect(withRetry(model, { logger, pauseMs: 60_000 }), controller.signal),
    ).rejects.toBe(failure);
    expect(model.calls()).toBe(1);
  });

  it("does not retry for a visitor who has already left", async () => {
    const { logger } = logCapture();
    const model = scripted([{ fail: unavailable() }, { events: [end] }]);
    const controller = new AbortController();
    controller.abort();
    await expect(
      collect(withRetry(model, { logger, pauseMs: 0 }), controller.signal),
    ).rejects.toBeInstanceOf(LlmError);
    expect(model.calls()).toBe(1);
  });

  it("counts the retry against the shared model budget", async () => {
    const { logger } = logCapture();
    const model = scripted([{ fail: unavailable() }, { events: [end] }]);
    const budget = createModelBudget({ perMinute: 10, perDay: 100 });
    const events = await collect(withRetry(withBudget(model, budget), { logger, pauseMs: 0 }));

    expect(events).toEqual([end]);
    // Two model requests were used: the one that failed and the retry.
    for (let used = 2; used < 10; used += 1) expect(budget.take().ok).toBe(true);
    expect(budget.take().ok).toBe(false);
  });

  it("fails as rate_limited when the budget has no room left for the retry", async () => {
    const { logger } = logCapture();
    const model = scripted([{ fail: unavailable() }, { events: [end] }]);
    const budget = createModelBudget({ perMinute: 1, perDay: 100 });
    await expect(
      collect(withRetry(withBudget(model, budget), { logger, pauseMs: 0 })),
    ).rejects.toMatchObject({ kind: "rate_limited" });
    expect(model.calls()).toBe(1);
  });
});
