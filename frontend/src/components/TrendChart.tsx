"use client";

import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MetricPoint } from "@/lib/api";
import { formatMetric } from "@/lib/metrics";

/**
 * One series over time. Straight segments only: a smoothed curve would draw
 * values between reporting periods that were never measured.
 */
export default function TrendChart({
  history,
  metricKey,
  unit,
  annual,
  height = 64,
}: {
  history: MetricPoint[];
  metricKey: string;
  unit: string | null;
  /** Calendar-year figures; otherwise periods are five-year windows. */
  annual: boolean;
  height?: number;
}) {
  const formatPeriod = (p: number) => (annual ? String(p) : `${p - 4}–${p}`);
  if (history.length < 2) {
    return <p className="text-xs text-ink-faint">One reporting period so far</p>;
  }
  const first = history[0].period;
  const last = history[history.length - 1].period;

  return (
    <div>
      <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={history} margin={{ top: 6, right: 6, bottom: 4, left: 6 }}>
          <XAxis dataKey="period" type="number" domain={[first, last]} hide />
          <YAxis hide domain={["auto", "auto"]} />
          <Tooltip
            cursor={{ stroke: "var(--rule-strong)", strokeWidth: 1 }}
            content={({ active, payload }) => {
              const point = active ? (payload?.[0]?.payload as MetricPoint | undefined) : undefined;
              if (!point) return null;
              return (
                <div className="border border-rule bg-surface px-2.5 py-1.5 text-xs shadow-sm">
                  <div className="text-ink-faint">{formatPeriod(point.period)}</div>
                  <div className="tabular font-semibold text-ink">{formatMetric(metricKey, point.value, unit)}</div>
                </div>
              );
            }}
          />
          <Line
            type="linear"
            dataKey="value"
            stroke="var(--series-1)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            isAnimationActive={false}
            dot={(props) => {
              const { cx, cy, index } = props as { cx: number; cy: number; index: number };
              if (index !== history.length - 1) return <g key={index} />;
              return <circle key={index} cx={cx} cy={cy} r={4} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={2} />;
            }}
            activeDot={{ r: 4, fill: "var(--series-1)", stroke: "var(--surface)", strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
      </div>
      <div className="tabular mt-1 flex justify-between border-t border-rule pt-1 text-[11px] text-ink-faint">
        <span>{formatPeriod(first)}</span>
        <span>{formatPeriod(last)}</span>
      </div>
    </div>
  );
}
