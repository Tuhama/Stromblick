import type { ChartColors } from "./chart-colors";
import type { ChartOption } from "./echarts";

/**
 * The plot area of every chart over time. The top leaves room for the unit above the y axis; the
 * labels are kept inside the box, so the chart never spills out of its element.
 */
export const CHART_GRID = {
  left: 8,
  right: 16,
  top: 36,
  bottom: 8,
  outerBoundsMode: "same",
  outerBoundsContain: "axisLabel",
} as const satisfies ChartOption["grid"];

interface ValueAxisInput {
  /** Written above the axis, so a reader sees what the numbers mean without the caption. */
  unit: string;
  colors: ChartColors;
  /** Writes a tick value in the reader's language; ECharts' own format when left out. */
  formatValue?: (value: number) => string;
}

/** The y axis of a chart: values with grid lines, and the unit as the axis name. */
export function valueAxis({
  unit,
  colors,
  formatValue,
}: ValueAxisInput): NonNullable<ChartOption["yAxis"]> {
  return {
    type: "value",
    name: unit,
    nameLocation: "end",
    nameGap: 14,
    nameTextStyle: { color: colors.text, align: "left" },
    axisLabel: formatValue
      ? { color: colors.text, formatter: formatValue }
      : { color: colors.text },
    splitLine: { lineStyle: { color: colors.grid } },
  };
}
