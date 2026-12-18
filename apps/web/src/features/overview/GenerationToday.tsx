import { lazy, Suspense, useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { tooManyRequestsMessage } from "../../api/error-message";
import { ChartPanel } from "../../charts/ChartPanel";
import { DataTable } from "../../charts/DataTable";
import { currentLanguage } from "../../i18n";
import { berlinZoneName, formatDate, todayInBerlin } from "../../time/berlin";
import { formatEnergy, generationRows, groupGeneration } from "./generation";
import { fallbackDay, formatMoment } from "./newest-data";
import { useGeneration } from "./use-generation";
import { useNewestData } from "./use-newest-data";

// Its own chunk, like the price chart: ECharts is downloaded after the page is on screen.
const GenerationChart = lazy(() => import("./GenerationChart"));

/**
 * Today's electricity generation by source, as a stacked chart with a legend. When today has no
 * figures yet, the newest day that has them, under its date.
 */
export function GenerationToday() {
  const { t } = useTranslation();
  const titleId = useId();
  const today = todayInBerlin();
  const todays = useGeneration(today);
  const newest = useNewestData();
  const olderDay = fallbackDay(todays.status === "empty", newest.generation, today);
  // With no older day, this is today's query again: TanStack Query answers it from the cache.
  const generation = useGeneration(olderDay ?? today);

  // Groups without any data are left out, so the legend lists only what the chart shows.
  const layers = useMemo(
    () => groupGeneration(generation.series).filter((layer) => layer.points.length > 0),
    [generation.series],
  );
  // The zone name (CET or CEST) is that of the day shown; the day's date at noon is always inside it.
  const dayNoon = Date.parse(`${olderDay ?? today}T12:00:00Z`);
  const zoneMoment = layers[0]?.points.at(-1)?.[0] ?? dayNoon;
  const language = currentLanguage();
  const date = formatDate(dayNoon, language);
  const tableRows = useMemo(() => generationRows(layers), [layers]);

  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="text-lg font-semibold">
        {olderDay === null ? t("generation.title") : t("overview.generation.titleOn", { date })}
      </h2>
      {olderDay !== null && (
        <p className="mt-1 text-sm text-muted-foreground">{t("overview.generation.olderDay")}</p>
      )}
      {/* Tall enough for the chart, legend and note, so the sections below stay put as they appear. */}
      <div className="mt-3 min-h-[26rem]">
        <ChartPanel
          status={generation.status}
          messages={{
            loading: t("overview.loading"),
            error: tooManyRequestsMessage(t, generation.error) ?? t("overview.generation.error"),
            // Without figures for today, say how far the data does reach.
            empty:
              newest.generation === null
                ? t("overview.generation.empty")
                : t("overview.generation.emptyNewest", {
                    time: formatMoment(newest.generation, language),
                  }),
          }}
          refreshFailed={generation.refreshFailed}
          onRetry={generation.retry}
          frameHeight="h-[26rem]"
        >
          <Suspense fallback={<div className="h-72" />}>
            <GenerationChart layers={layers} unit="MWh" />
          </Suspense>
          <p className="mt-4 text-sm text-muted-foreground">
            {t("overview.generation.note", { zone: berlinZoneName(zoneMoment, language) })}
          </p>
          <DataTable
            caption={
              olderDay === null
                ? t("overview.generation.tableCaption", {
                    zone: berlinZoneName(zoneMoment, language),
                  })
                : t("overview.generation.tableCaptionOn", {
                    date,
                    zone: berlinZoneName(zoneMoment, language),
                  })
            }
            columns={[
              ...layers.map((layer) => t(`generation.groups.${layer.id}`)),
              t("overview.generation.total"),
            ]}
            rows={tableRows}
            formatValue={(value) => formatEnergy(value, language)}
          />
        </ChartPanel>
      </div>
    </section>
  );
}
