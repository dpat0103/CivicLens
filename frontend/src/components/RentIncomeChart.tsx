"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MetricPoint } from "@/lib/api";

interface Row {
  period: number;
  rent: number;
  income: number;
}

const SERIES = [
  { key: "rent", label: "Median rent", color: "var(--series-1)" },
  { key: "income", label: "Median household income", color: "var(--series-2)" },
] as const;

/** Rent and income growth on one axis, both indexed to 100 in the first shared period. */
export default function RentIncomeChart({ rent, income }: { rent: MetricPoint[]; income: MetricPoint[] }) {
  const incomeBy = new Map(income.map((p) => [p.period, p.value]));
  // A capped Census value ($3,501 for "$3,500 or more") has no true level to index.
  const cappedPeriods = new Set([...rent, ...income].filter((p) => p.capped).map((p) => p.period));
  const shared = rent.filter((p) => incomeBy.has(p.period) && p.value > 0 && !cappedPeriods.has(p.period));
  if (shared.length < 2) return null;
  const base = { rent: shared[0].value, income: incomeBy.get(shared[0].period)! };
  const rows: Row[] = shared.map((p) => ({
    period: p.period,
    rent: Math.round((p.value / base.rent) * 1000) / 10,
    income: Math.round((incomeBy.get(p.period)! / base.income) * 1000) / 10,
  }));
  const first = rows[0].period;
  const last = rows[rows.length - 1].period;
  const values = rows.flatMap((r) => [r.rent, r.income]);
  const low = Math.floor(Math.min(...values, 100) / 5) * 5;
  const high = Math.ceil(Math.max(...values) / 5) * 5;

  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <span className="text-sm font-semibold text-ink">
          Growth since {first - 4}–{first} <span className="font-normal text-ink-faint">(= 100)</span>
        </span>
        <ul className="flex flex-wrap gap-4 text-xs text-ink-muted">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="w-5 border-t-2" style={{ borderColor: s.color, borderStyle: s.key === "income" ? "dashed" : "solid" }} />
              {s.label}
            </li>
          ))}
        </ul>
      </figcaption>
      <div className="mt-3 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 44, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--rule)" />
            <XAxis
              dataKey="period"
              type="number"
              domain={[first, last]}
              ticks={rows.map((r) => r.period)}
              tickFormatter={(p: number) => String(p)}
              tick={{ fontSize: 12, fill: "var(--ink-faint)" }}
              tickLine={false}
              axisLine={{ stroke: "var(--rule-strong)" }}
            />
            <YAxis
              domain={[low, high]}
              tick={{ fontSize: 12, fill: "var(--ink-faint)" }}
              tickLine={false}
              axisLine={false}
              width={36}
            />
            <Tooltip
              cursor={{ stroke: "var(--rule-strong)" }}
              content={({ active, payload }) => {
                const row = active ? (payload?.[0]?.payload as Row | undefined) : undefined;
                if (!row) return null;
                return (
                  <div className="border border-rule bg-surface px-3 py-2 text-xs shadow-sm">
                    <div className="text-ink-faint">
                      {row.period - 4}–{row.period}
                    </div>
                    {SERIES.map((s) => (
                      <div key={s.key} className="mt-0.5 flex items-center gap-2 text-ink">
                        <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                        {s.label}
                        <span className="tabular ml-auto pl-3 font-semibold">{row[s.key]}</span>
                      </div>
                    ))}
                  </div>
                );
              }}
            />
            {SERIES.map((s) => (
              <Line
                key={s.key}
                type="linear"
                dataKey={s.key}
                stroke={s.color}
                strokeWidth={2.5}
                strokeDasharray={s.key === "income" ? "6 3" : undefined}
                isAnimationActive={false}
                dot={false}
                activeDot={{ r: 4, fill: s.color, stroke: "var(--surface)", strokeWidth: 2 }}
                label={(props) => {
                  const { x, y, index, value } = props as { x: number; y: number; index: number; value: number };
                  if (index !== rows.length - 1) return <g key={index} />;
                  return (
                    <text key={index} x={x + 8} y={y + 4} fontSize={11} fontWeight={600} fill="var(--ink)">
                      {value}
                    </text>
                  );
                }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="sr-only">
        {`Between ${first - 4}–${first} and ${last - 4}–${last}, median rent reached ${rows[rows.length - 1].rent} and median household income ${rows[rows.length - 1].income}, where 100 is the ${first - 4}–${first} level.`}
      </p>
    </figure>
  );
}
