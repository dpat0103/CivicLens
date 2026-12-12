import Link from "next/link";
import type { CSSProperties } from "react";
import type { CompareResponse, CompareRow } from "@/lib/api";
import { formatPct, formatValue } from "@/lib/format";
import { CATEGORY_LABELS, CATEGORY_ORDER, METRICS, cappedSide, formatMetric, metricLabel, periodLabel } from "@/lib/metrics";

function changeText(unit: string, value: number, baseline: number) {
  if (unit === "%") {
    const pts = value - baseline;
    return `${pts > 0 ? "+" : ""}${pts.toFixed(1)} pts`;
  }
  return baseline === 0 ? `from ${formatValue(baseline, unit)}` : formatPct((value / baseline - 1) * 100);
}

export const townColors = [
  "bg-series-1", "bg-series-2", "bg-series-3", "bg-series-4", "bg-series-5", "bg-series-6",
];

export default function CompareTable({ data }: { data: CompareResponse }) {
  const { metric_keys, rows } = data;
  const groups = CATEGORY_ORDER.map((cat) => ({
    cat,
    keys: Object.keys(METRICS).filter((key) => metric_keys.includes(key) && METRICS[key].category === cat),
  })).filter((g) => g.keys.length);

  return (
    <div className="overflow-x-auto rounded-2xl border border-rule bg-surface">
      <table
        className="w-full table-fixed border-separate border-spacing-0 text-left text-sm max-sm:block sm:min-w-[var(--table-width)]"
        style={{ "--table-width": `${14 + rows.length * 10}rem` } as CSSProperties}
      >
        <caption className="sr-only">Indicators for the selected towns, with reporting periods</caption>
        <thead className="max-sm:block">
          <tr className="max-sm:grid max-sm:grid-cols-2">
            <th id="compare-indicator" scope="col" className="eyebrow bg-surface max-sm:sr-only sm:sticky sm:left-0 sm:w-56 sm:px-5 sm:py-5">
              Indicator
            </th>
            {rows.map(({ location }, i) => (
              <th key={location.fips} id={`town-${location.fips}`} scope="col" className="px-3 py-4 align-top sm:px-4 sm:py-5">
                <span aria-hidden="true" className={`mb-2 block h-1.5 w-10 rounded-full ${townColors[i]}`} />
                <Link
                  href={`/report/${location.fips}`}
                  className="serif text-lg leading-tight font-semibold tracking-tight wrap-anywhere hover:text-accent hover:underline sm:text-xl"
                >
                  {location.name}
                </Link>
                {location.county && !location.name.includes(`(${location.county} County)`) && (
                  <span className="mt-1 block text-xs font-normal text-ink-muted">{location.county} County</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map(({ cat, keys }) => (
          <tbody key={cat} className="max-sm:block">
            <tr className="max-sm:block">
              <th id={`category-${cat}`} scope="rowgroup" colSpan={rows.length + 1} className="bg-ink py-2.5 text-white max-sm:block">
                <span className="sticky left-0 inline-block px-3 text-base font-semibold sm:px-5">
                  {CATEGORY_LABELS[cat]}
                  {cat === "employment" && " · Countywide"}
                </span>
              </th>
            </tr>
            {keys.map((key) => (
              <MetricRow key={key} metric={key} rows={rows} />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function MetricRow({ metric, rows }: { metric: string; rows: CompareRow[] }) {
  const { unit, note, category } = METRICS[metric];
  const details = rows.map((row) => row.metric_details?.[metric]);
  const values = rows.map((row, i) => details[i]?.value ?? row.metrics[metric] ?? null);
  // If the API cannot match periods, it returns each town's latest figure.
  // A capped median is a threshold, so it cannot determine a bar length.
  const periods = new Set(details.flatMap((detail) => detail?.period == null ? [] : [detail.period]));
  const comparable = periods.size === 1 && details.every(
    (detail) => detail?.period != null && detail.value >= 0 && !detail.capped && !cappedSide(metric, detail.value),
  );
  const max = comparable ? Math.max(...values.map((v) => v ?? 0)) : 0;

  return (
    <tr className="group max-sm:grid max-sm:grid-cols-2">
      <th
        id={`metric-${metric}`}
        scope="row"
        headers={`compare-indicator category-${category}`}
        className="col-span-2 border-t border-rule bg-surface px-3 pt-4 pb-2 align-top font-normal group-hover:bg-paper sm:sticky sm:left-0 sm:px-5 sm:py-5"
      >
        <span className="text-base font-semibold">{metricLabel(metric)}</span>
        <span className="mt-1 block text-[13px] text-ink-muted">{note}</span>
        {periods.size > 1 && (
          <span className="mt-2 block text-xs font-medium text-flag">Reporting periods differ</span>
        )}
      </th>
      {rows.map(({ location }, i) => {
        const detail = details[i];
        const value = values[i];
        return (
          <td
            key={location.fips}
            headers={`town-${location.fips} category-${category} metric-${metric}`}
            className="px-3 pt-2 pb-4 align-top group-hover:bg-paper sm:border-t sm:border-rule sm:px-4 sm:py-5"
          >
            <span aria-hidden="true" className="mb-1 flex items-center gap-2 text-xs font-medium wrap-anywhere sm:hidden">
              <span className={`size-2.5 shrink-0 rounded-full ${townColors[i]}`} />
              {location.name}
            </span>
            {value == null ? (
              <span className="text-sm text-ink-muted">Unavailable</span>
            ) : (
              <span className="tabular text-lg font-semibold tracking-tight text-ink sm:text-xl">
                {formatMetric(metric, value, unit)}
              </span>
            )}
            {value != null && max > 0 && (
              <span aria-hidden="true" className="my-2 block h-2 rounded-full bg-rule">
                <span
                  className={`block h-full rounded-full ${townColors[i]}`}
                  style={{ width: `${(value / max) * 100}%` }}
                />
              </span>
            )}
            {detail && (
              <div className="tabular mt-1 text-[13px] text-ink-muted">
                {periodLabel(metric, detail.period)}
                {detail.baseline_value != null && detail.baseline_period != null &&
                  !detail.capped && !detail.baseline_capped &&
                  !cappedSide(metric, detail.value) && !cappedSide(metric, detail.baseline_value) && (
                  <p>
                    <span className="font-semibold text-ink">{changeText(unit, detail.value, detail.baseline_value)}</span>{" "}
                    since {periodLabel(metric, detail.baseline_period)}
                  </p>
                )}
                {detail.per_thousand_residents != null && <p>{detail.per_thousand_residents} per 1,000 residents</p>}
                {detail.provenance === "simulated" && <p className="font-medium text-flag">Demo data</p>}
                {detail.source_url && (
                  <a
                    href={detail.source_url}
                    aria-label={`Source for ${metricLabel(metric)} in ${location.name}, ${periodLabel(metric, detail.period)}`}
                    className="mt-1 block w-fit text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent"
                  >
                    Source
                  </a>
                )}
              </div>
            )}
          </td>
        );
      })}
    </tr>
  );
}
