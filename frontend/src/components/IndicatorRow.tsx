import Link from "next/link";
import type { MetricContext, MetricSeries } from "@/lib/api";
import {
  CAP_NOTE,
  METRICS,
  TONE_CLASS,
  cappedSide,
  changeFor,
  formatMetric,
  isAnnual,
  metricLabel,
  ordinal,
  periodLabel,
  rankLabel,
} from "@/lib/metrics";
import PercentileStrip from "@/components/PercentileStrip";
import TrendChart from "@/components/TrendChart";

/** One indicator on a town report: value, change, statewide position and trend. */
export default function IndicatorRow({
  series,
  context,
  townName,
}: {
  series: MetricSeries;
  context?: MetricContext;
  townName: string;
}) {
  const key = series.metric_key;
  const meta = METRICS[key];
  const unit = meta?.unit ?? series.unit;
  const change = changeFor(series);
  const peers = context?.scope === "county" ? "counties" : "NJ towns";

  return (
    <li className="grid gap-x-8 gap-y-4 rounded-2xl border border-rule bg-surface p-5 sm:p-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.9fr)] md:items-center">
      <div>
        <h3 className="text-lg font-semibold text-ink">{metricLabel(key, series.label)}</h3>
        {meta?.note && <p className="mt-0.5 text-sm text-ink-muted">{meta.note}</p>}
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-[1.65rem] font-semibold leading-none tracking-tight text-ink">
            {formatMetric(key, series.latest_value, unit)}
          </span>
          <span className="tabular text-xs text-ink-faint">{periodLabel(key, series.latest_period)}</span>
          {series.provenance === "simulated" && (
            <span className="bg-flag-soft px-1.5 py-0.5 text-xs font-medium text-flag">Demo data</span>
          )}
        </div>
        {cappedSide(key, series.latest_value) && <p className="mt-1.5 text-xs text-ink-faint">{CAP_NOTE}</p>}
        {change && (
          <p className="mt-1.5 text-sm">
            <span className={`tabular font-medium ${TONE_CLASS[change.tone]}`}>{change.text}</span>{" "}
            <span className="text-ink-faint">{change.since}</span>
          </p>
        )}
      </div>

      <div>
        {context ? (
          <>
            <p className="mb-2 text-sm text-ink">
              <span className="font-semibold">{rankLabel(context.rank, context.ties)}</span>
              <span className="text-ink-muted">
                {" "}
                of {context.count.toLocaleString()} {peers}
                {context.measure === "per_1000" && " per resident"}
                {context.period !== series.latest_period && ` in ${periodLabel(key, context.period)}`}
              </span>
              {context.county_rank != null && context.county_count != null && (
                <span className="text-ink-faint">
                  {" · "}
                  {ordinal(context.county_rank)} of {context.county_count} in county
                </span>
              )}
            </p>
            <PercentileStrip context={context} metricKey={key} unit={unit} townName={townName} />
            <Link
              href={`/rankings?metric=${key}`}
              className="mt-3 inline-block text-sm font-medium text-accent hover:underline hover:underline-offset-4"
            >
              See all {peers}
            </Link>
          </>
        ) : (
          <p className="text-sm text-ink-faint">No statewide ranking for this period.</p>
        )}
      </div>

      <div>
        <TrendChart history={series.history} metricKey={key} unit={unit} annual={isAnnual(key)} />
        {series.source_url && (
          <a href={series.source_url} className="mt-2 inline-block text-xs underline underline-offset-4 text-ink-faint hover:text-accent">
            Source: {series.source ?? "data release"}
          </a>
        )}
      </div>
    </li>
  );
}
