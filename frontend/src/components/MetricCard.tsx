"use client";

import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MetricSeries } from "@/lib/api";
import {
  ANNUAL_METRICS,
  changeAmount,
  formatChange,
  formatValue,
  INVERTED_METRICS,
  periodLabel,
} from "@/lib/format";

type Tone = "favourable" | "unfavourable" | "neutral";

function movement(amount: number | null, inverted: boolean): Tone {
  if (amount === null || Math.abs(amount) < 0.05) return "neutral";
  const good = inverted ? amount < 0 : amount > 0;
  return good ? "favourable" : "unfavourable";
}

// Colours come from the design tokens in globals.css, so the chart and the
// figures beneath it cannot drift apart.
const TONE: Record<Tone, { color: string; text: string }> = {
  favourable: { color: "var(--favourable)", text: "text-favourable" },
  unfavourable: { color: "var(--unfavourable)", text: "text-unfavourable" },
  neutral: { color: "var(--neutral)", text: "text-ink-faint" },
};

type Change = { label: string; text: string; tone: Tone };

/**
 * The changes a card can honestly show.
 *
 * Annual measures compare calendar years, so one- and three-year changes
 * are meaningful. American Community Survey figures are five-year
 * estimates: consecutive releases share four of their five survey years,
 * so a "one-year change" mostly measures overlap. Those cards show a
 * single change from the latest estimate that shares no years with the
 * current one, the comparison the Method page recommends.
 */
function changesFor(series: MetricSeries): Change[] | null {
  const inverted = INVERTED_METRICS.has(series.metric_key);
  const valueAt = (period: number | null) =>
    period == null ? undefined : series.history.find((point) => point.period === period)?.value;

  const change = (baselinePeriod: number | null, label: string): Change | null => {
    const baseline = valueAt(baselinePeriod);
    if (baseline === undefined) return null;
    const text = formatChange(series.latest_value, baseline, series.unit, { short: true });
    if (text === null) return null;
    return { label, text, tone: movement(changeAmount(series.latest_value, baseline, series.unit), inverted) };
  };

  if (!ANNUAL_METRICS.has(series.metric_key)) {
    const baseline = series.baseline_5y_period;
    const fiveYear = baseline == null ? null : change(baseline, `since ${periodLabel(baseline, series.metric_key)}`);
    return fiveYear ? [fiveYear] : null;
  }

  const yearLabel = (baseline: number | null, years: number) =>
    baseline !== null && baseline !== series.latest_period - years ? `since ${baseline}` : `${years} yr`;
  const annual = [
    change(series.baseline_1y_period, yearLabel(series.baseline_1y_period, 1)),
    change(series.baseline_3y_period, yearLabel(series.baseline_3y_period, 3)),
  ].filter((item): item is Change => item !== null);
  return annual.length ? annual : null;
}

export default function MetricCard({ series }: { series: MetricSeries }) {
  const changes = changesFor(series);
  const tone = TONE[changes?.at(-1)?.tone ?? "neutral"];
  const gradientId = `grad-${series.metric_key}`;
  const countywide = series.label.includes("Countywide");

  return (
    <article className="border border-rule bg-surface">
      <div className="px-5 pt-4">
        <h3 className="text-sm text-ink-muted">
          {series.label.replace(" (Countywide)", "")}
        </h3>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="tabular text-[1.75rem] font-medium leading-none text-ink">
            {formatValue(series.latest_value, series.unit)}
          </span>
          <span className="tabular text-xs text-ink-faint">
            {periodLabel(series.latest_period, series.metric_key)}
          </span>
        </div>
        {countywide && (
          <span className="mt-2 inline-block text-xs text-ink-faint">
            Reported countywide
          </span>
        )}
      </div>

      <div className="mt-3 h-16">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={series.history}
            margin={{ top: 2, right: 0, bottom: 0, left: 0 }}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={tone.color} stopOpacity={0.22} />
                <stop offset="100%" stopColor={tone.color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <XAxis dataKey="period" hide />
            <YAxis hide domain={["dataMin", "dataMax"]} />
            <Tooltip
              cursor={{ stroke: "var(--rule-strong)", strokeWidth: 1 }}
              contentStyle={{
                border: "1px solid var(--rule)",
                borderRadius: 0,
                fontSize: 12,
                padding: "6px 8px",
                boxShadow: "none",
              }}
              labelStyle={{ color: "var(--ink-faint)" }}
              labelFormatter={(period) =>
                typeof period === "number" ? periodLabel(period, series.metric_key) : String(period)
              }
              formatter={(value) => [
                formatValue(typeof value === "number" ? value : null, series.unit),
                "",
              ]}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={tone.color}
              strokeWidth={1.5}
              fill={`url(#${gradientId})`}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <dl className="flex divide-x divide-rule border-t border-rule text-sm">
        {changes ? (
          changes.map((item) => (
            <div key={item.label} className="flex-1 px-5 py-2.5">
              <dt className="text-xs text-ink-faint">{item.label}</dt>
              <dd className={`tabular ${TONE[item.tone].text}`}>{item.text}</dd>
            </div>
          ))
        ) : (
          <div className="flex-1 px-5 py-2.5">
            <dt className="text-xs text-ink-faint">Change</dt>
            <dd className="text-xs text-ink-faint">
              {ANNUAL_METRICS.has(series.metric_key)
                ? "No earlier year to compare"
                : "No earlier non-overlapping estimate"}
            </dd>
          </div>
        )}
      </dl>
    </article>
  );
}
