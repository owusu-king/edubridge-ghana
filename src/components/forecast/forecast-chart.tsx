import { ColumnChart } from "@/components/charts/column-chart";

export interface ForecastChartWeek {
  from: string;
  /** "3 Nov – 9 Nov" */
  label: string;
  /** Collected in the week so far; null before it starts. */
  actualPesewas: number | null;
  /** Expected in the rest of the week; null once it is over. */
  likelyPesewas: number | null;
  lowPesewas: number | null;
  highPesewas: number | null;
}

/**
 * Money collected and expected per week (FCT-01): collected weeks solid, forecast weeks light with a dashed outline (so
 * the two differ by more than colour), the range a thin line. The page's table has the same figures.
 */
export function ForecastChart({
  currency,
  weeks,
  caption,
}: {
  currency: string;
  weeks: ForecastChartWeek[];
  caption: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2" aria-hidden="true">
        <span className="inline-flex items-center gap-2">
          <span className="size-3 rounded-[3px] bg-series" />
          Collected
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="size-3 rounded-[3px] border border-dashed border-series bg-series/15" />
          Forecast, likely
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-3 w-px bg-ink-2" />
          Forecast range
        </span>
      </div>
      <ColumnChart
        currency={currency}
        label={caption}
        empty="Nothing collected or expected"
        columns={weeks.map((w) => ({
          key: w.from,
          label: w.label.split(" – ")[0]!,
          title: w.label,
          value: w.actualPesewas ?? 0,
          expected:
            w.likelyPesewas === null
              ? null
              : { likely: w.likelyPesewas, low: w.lowPesewas ?? 0, high: w.highPesewas ?? 0 },
        }))}
      />
    </div>
  );
}
