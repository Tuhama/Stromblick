/** One figure under a chart: its label, its value (already formatted) and, if it has one, when. */
export interface Figure {
  label: string;
  value: string;
  time: string | null;
}

interface FiguresProps {
  figures: readonly Figure[];
  /** The unit after each value, e.g. "EUR/MWh". */
  unit: string;
}

/**
 * The lowest, highest and average value under a chart. Three columns from the sm breakpoint up.
 * On phones each figure is a row: the label, then the value with its unit, and the time under the
 * value. Three columns there leave a value no room for its unit, and a date no room at all.
 */
export function Figures({ figures, unit }: FiguresProps) {
  return (
    <dl className="mt-4 grid grid-cols-1 gap-1 sm:grid-cols-3 sm:gap-4">
      {figures.map((figure) => (
        <div
          key={figure.label}
          className="grid grid-cols-[7rem_1fr] items-baseline gap-x-2 sm:block"
        >
          <dt className="text-sm text-muted-foreground">{figure.label}</dt>
          <dd className="font-semibold whitespace-nowrap tabular-nums">
            {figure.value} <span className="text-sm font-normal text-muted-foreground">{unit}</span>
          </dd>
          {figure.time !== null && (
            <dd className="col-start-2 text-sm text-muted-foreground">{figure.time}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}
