import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Figures } from "./Figures";

const FIGURES = [
  { label: "Lowest", value: "27.17", time: "at 09:15" },
  { label: "Highest", value: "112.00", time: "at 19:00" },
  { label: "Average", value: "68.45", time: null },
];

describe("Figures", () => {
  it("pairs each label with its value, unit and time", () => {
    render(<Figures figures={FIGURES} unit="EUR/MWh" />);

    const terms = screen.getAllByRole("term").map((term) => term.textContent);
    expect(terms).toEqual(["Lowest", "Highest", "Average"]);
    const details = screen.getAllByRole("definition").map((detail) => detail.textContent);
    expect(details).toEqual([
      "27.17 EUR/MWh",
      "at 09:15",
      "112.00 EUR/MWh",
      "at 19:00",
      "68.45 EUR/MWh",
    ]);
  });

  it("puts a figure in a row on phones and in three columns from sm up", () => {
    const { container } = render(<Figures figures={FIGURES} unit="EUR/MWh" />);

    const list = container.querySelector("dl");
    expect(list).toHaveClass("grid-cols-1", "sm:grid-cols-3");
    // The value and its unit never break apart.
    expect(screen.getAllByRole("definition")[0]).toHaveClass("whitespace-nowrap");
  });
});
