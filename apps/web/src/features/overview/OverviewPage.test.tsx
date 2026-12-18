import { HOUR, MINUTE } from "@stromblick/shared";
import { screen } from "@testing-library/react";
import i18n from "i18next";
import { describe, expect, it, vi } from "vitest";
import type { StatusResponse } from "@stromblick/shared";
import { renderApp } from "../../test/render";

/** Answers /status with the given last success, and everything else as the default stub does. */
function stubStatus(status: StatusResponse | number) {
  const defaultFetch = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>((input, init) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (!url.endsWith("/status")) return defaultFetch(input, init);
      return Promise.resolve(
        typeof status === "number" ? Response.json({}, { status }) : Response.json(status),
      );
    }),
  );
}

function succeededAgo(milliseconds: number): StatusResponse {
  const at = new Date(Date.now() - milliseconds).toISOString();
  return {
    lastSuccessAt: at,
    lastRun: { status: "SUCCEEDED", finishedAt: at },
    latestReadings: {},
  };
}

describe("overview data freshness", () => {
  it("shows no warning when the data is fresh", async () => {
    renderApp("/");
    expect(await screen.findByText("Data updated 20 minutes ago")).toBeInTheDocument();
    expect(screen.queryByText("Warning:")).not.toBeInTheDocument();
  });

  it("accepts one missed hourly update without a warning", async () => {
    stubStatus(succeededAgo(2 * HOUR + 30 * MINUTE));
    renderApp("/");
    expect(await screen.findByText("Data updated 3 hours ago")).toBeInTheDocument();
    expect(screen.queryByText("Warning:")).not.toBeInTheDocument();
  });

  it("warns when the data is older than expected, and still shows the charts", async () => {
    stubStatus(succeededAgo(5 * HOUR));
    renderApp("/");

    expect(await screen.findByText(/The data is out of date/)).toHaveTextContent(
      "The data is out of date: the last successful update was 5 hours ago.",
    );
    expect(screen.getByText("Warning:")).toBeInTheDocument();
    // The last data is still on screen, not a blank chart.
    expect(await screen.findByRole("img", { name: "generation chart" })).toBeInTheDocument();
  });

  it("says the data service has a problem when it answers with an error", async () => {
    stubStatus(503);
    renderApp("/");
    expect(
      await screen.findByText(
        "Stromblick's data service has a problem right now. Please try again later.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/can't be reached/)).not.toBeInTheDocument();
  });

  it("says the data service can't be reached only when the request didn't get through", async () => {
    const defaultFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = input instanceof Request ? input.url : input.toString();
        return url.endsWith("/status")
          ? Promise.reject(new TypeError("Failed to fetch"))
          : defaultFetch(input, init);
      }),
    );
    renderApp("/");
    expect(
      await screen.findByText(
        "Stromblick's data service can't be reached right now. Check your connection, or try again in a moment.",
      ),
    ).toBeInTheDocument();
  });

  it("says how long to wait after too many requests", async () => {
    const defaultFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((input, init) => {
        const url = input instanceof Request ? input.url : input.toString();
        return url.endsWith("/status")
          ? Promise.resolve(Response.json({}, { status: 429, headers: { "Retry-After": "20" } }))
          : defaultFetch(input, init);
      }),
    );
    renderApp("/");
    expect(
      await screen.findByText("Too many requests. Please try again in 20 seconds."),
    ).toBeInTheDocument();
  });
});

describe("overview newest data", () => {
  it("says how new the prices and the generation figures are, in German time", async () => {
    renderApp("/");
    expect(await screen.findByText(/^Newest data:/)).toHaveTextContent(
      "Newest data: prices up to Nov 11, 2026, 23:45 CET and generation up to Nov 10, 2026, 15:00 CET.",
    );
  });

  it("names only what it knows", async () => {
    stubStatus({
      ...succeededAgo(20 * MINUTE),
      latestReadings: { "price-day-ahead": "2026-11-19T22:45:00.000Z" },
    });
    renderApp("/");
    expect(await screen.findByText(/^Newest data:/)).toHaveTextContent(
      "Newest data: prices up to Nov 19, 2026, 23:45 CET.",
    );
  });

  it("shows no line when the API knows no newest readings", async () => {
    stubStatus(succeededAgo(20 * MINUTE));
    renderApp("/");
    expect(await screen.findByText("Data updated 20 minutes ago")).toBeInTheDocument();
    expect(screen.queryByText(/^Newest data:/)).not.toBeInTheDocument();
  });

  it("is written in German for a German reader", async () => {
    await i18n.changeLanguage("de");
    renderApp("/");
    expect(await screen.findByText(/^Neueste Daten:/)).toHaveTextContent(
      "Neueste Daten: Preise bis 11.11.2026, 23:45 MEZ und Erzeugung bis 10.11.2026, 15:00 MEZ.",
    );
  });
});
