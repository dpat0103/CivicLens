import type { MetricContext } from "@/lib/api";
import { formatCompared, rankPhrase } from "@/lib/metrics";

/**
 * A town's position on a 0–100 percentile scale. The shaded band is the
 * middle half of the state; the tick is the median. Values are labelled at
 * the ends and the median so the scale reads without a tooltip.
 */
export default function PercentileStrip({
  context,
  metricKey,
  unit,
  townName,
  compact = false,
}: {
  context: MetricContext;
  metricKey: string;
  unit: string | null;
  townName: string;
  compact?: boolean;
}) {
  const { percentile, state } = context;
  const position = percentile ?? 50;
  const peers = context.scope === "county" ? "counties" : "towns";
  const label = `${townName}: ${rankPhrase(context)}${
    percentile != null ? `, higher than ${percentile}% of ${peers}` : ""
  }. State median ${state.median != null ? formatCompared(context, metricKey, unit, state.median) : "unavailable"}.`;

  return (
    <figure aria-label={label} className="w-full">
      <div className="relative h-5" aria-hidden="true">
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-rule" />
        <div className="absolute top-1/2 h-1.5 -translate-y-1/2 bg-seq-2" style={{ left: "25%", width: "50%" }} />
        <div className="absolute left-1/2 top-1/2 h-3.5 w-px -translate-y-1/2 bg-ink-muted" />
        <div
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-accent shadow-[0_0_0_1px_var(--accent)]"
          style={{ left: `${position}%` }}
        />
      </div>
      {!compact && state.min != null && state.max != null && state.median != null && (
        <figcaption className="tabular mt-1 grid grid-cols-3 text-[11px] leading-tight text-ink-faint">
          <span>{formatCompared(context, metricKey, unit, state.min)}</span>
          <span className="text-center">Median {formatCompared(context, metricKey, unit, state.median)}</span>
          <span className="text-right">{formatCompared(context, metricKey, unit, state.max)}</span>
        </figcaption>
      )}
    </figure>
  );
}
