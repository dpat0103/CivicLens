"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import Histogram from "@/components/Histogram";
import { buttonClass, inputClass } from "@/components/ui";
import type { MetricInfo, Rankings } from "@/lib/api";
import { formatValue } from "@/lib/format";
import {
  CAP_NOTE,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  METRICS,
  cappedSide,
  formatMetric,
  metricLabel,
  periodLabel,
} from "@/lib/metrics";

type Sort = "high" | "low" | "name";

function csvCell(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export default function RankingsView({
  metrics,
  rankings,
  initialCounty,
}: {
  metrics: MetricInfo[];
  rankings: Rankings;
  initialCounty: string;
}) {
  const router = useRouter();
  const [county, setCounty] = useState(initialCounty);
  const [sort, setSort] = useState<Sort>("high");
  const { metric, rows } = rankings;
  const key = metric.metric_key;
  const unit = METRICS[key]?.unit ?? metric.unit;
  const perResident = metric.measure === "per_1000";
  const countyScope = metric.scope === "county";
  const peers = countyScope ? "counties" : "towns";
  const format = (v: number) => (perResident ? `${v.toFixed(1)}` : formatMetric(key, v, unit));

  const counties = useMemo(
    () => [...new Set(rows.map((r) => r.county).filter((c): c is string => Boolean(c)))].sort(),
    [rows],
  );
  const activeCounty = countyScope || !counties.includes(county) ? "" : county;

  const visible = useMemo(() => {
    const filtered = activeCounty ? rows.filter((r) => r.county === activeCounty) : rows;
    const sorted = [...filtered];
    if (sort === "low") sorted.reverse();
    if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
  }, [rows, activeCounty, sort]);

  const max = Math.max(...rows.map((r) => r.compared_value));
  const tiedRanks = useMemo(() => {
    const seen = new Map<number, number>();
    rows.forEach((r) => seen.set(r.rank, (seen.get(r.rank) ?? 0) + 1));
    return new Set([...seen].filter(([, n]) => n > 1).map(([rank]) => rank));
  }, [rows]);
  const capped = useMemo(
    () =>
      (["above", "below"] as const).flatMap((side) => {
        const at = rows.filter((r) => cappedSide(key, r.value) === side);
        return at.length ? [{ side, count: at.length, label: formatMetric(key, at[0].value, unit) }] : [];
      }),
    [rows, key, unit],
  );
  const highlighted = useMemo(
    () => new Set(rows.flatMap((r, i) => (activeCounty && r.county === activeCounty ? [i] : []))),
    [rows, activeCounty],
  );

  const grouped = CATEGORY_ORDER.map((cat) => ({
    cat,
    items: metrics.filter((m) => (METRICS[m.metric_key]?.category ?? m.category) === cat),
  })).filter((g) => g.items.length);

  function updateUrl(nextMetric: string, nextCounty: string) {
    const params = new URLSearchParams({ metric: nextMetric });
    if (nextCounty) params.set("county", nextCounty);
    return `/rankings?${params}`;
  }

  function chooseCounty(next: string) {
    setCounty(next);
    window.history.replaceState(null, "", updateUrl(key, next));
  }

  function download() {
    const header = [
      "rank",
      ...(countyScope ? ["county"] : ["town", "county", "fips"]),
      metricLabel(key, metric.label),
      ...(perResident ? ["per_1000_residents"] : []),
      "period",
      "census_cap",
    ];
    const lines = visible.map((r) => [
      r.rank,
      ...(countyScope ? [r.name] : [r.name, r.county ?? "", r.fips]),
      r.value,
      ...(perResident ? [r.compared_value] : []),
      periodLabel(key, rankings.period),
      // "above" when the value is the Census top code (3501 for $3,500 or more), "below" for the bottom code.
      cappedSide(key, r.value) ?? "",
    ]);
    const csv = [header, ...lines].map((row) => row.map(csvCell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `civiclens-${key}-${rankings.period}${activeCounty ? `-${activeCounty.toLowerCase()}` : ""}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const summary = rankings.summary;

  return (
    <>
      <div className="flex flex-wrap items-end gap-4 border-b border-rule pb-6">
        <div className="min-w-[16rem] flex-1 sm:max-w-sm">
          <label htmlFor="metric" className="eyebrow">
            Indicator
          </label>
          <select
            id="metric"
            value={key}
            onChange={(e) => router.push(updateUrl(e.target.value, activeCounty))}
            className={`mt-1.5 ${inputClass}`}
          >
            {grouped.map(({ cat, items }) => (
              <optgroup key={cat} label={CATEGORY_LABELS[cat]}>
                {items.map((m) => (
                  <option key={m.metric_key} value={m.metric_key}>
                    {metricLabel(m.metric_key, m.label)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        {!countyScope && (
          <div>
            <label htmlFor="county" className="eyebrow">
              County
            </label>
            <select id="county" value={activeCounty} onChange={(e) => chooseCounty(e.target.value)} className={`mt-1.5 ${inputClass} pr-8`}>
              <option value="">All counties</option>
              {counties.map((c) => (
                <option key={c} value={c}>
                  {c} County
                </option>
              ))}
            </select>
          </div>
        )}
        <button type="button" onClick={download} className={`${buttonClass.secondary} ml-auto`}>
          Download CSV
        </button>
      </div>

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div>
          <h2 className="serif text-2xl font-semibold tracking-tight text-ink">
            {metricLabel(key, metric.label)}
            {perResident && <span className="text-ink-muted"> per 1,000 residents</span>}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {METRICS[key]?.note} {periodLabel(key, rankings.period)} · {rows.length} {peers}
            {countyScope && ". BLS reports this figure for counties, not towns."}
          </p>
          {capped.length > 0 && (
            <p className="mt-2 text-sm text-ink-muted">
              {capped
                .map(({ count, label }) => `${count} ${count === 1 ? "town is" : "towns are"} at the Census limit of ${label}`)
                .join("; ")}
              , so they share a rank. {CAP_NOTE}
            </p>
          )}
          <div className="mt-6">
            <Histogram
              values={rows.map((r) => r.compared_value)}
              highlighted={highlighted}
              format={format}
              highlightLabel={activeCounty ? `${activeCounty} County` : undefined}
              noun={peers}
            />
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 self-start border-t-2 border-ink pt-4 text-sm">
          {(
            [
              ["Highest", summary.max],
              ["Lowest", summary.min],
              ["Median", summary.median],
              ["Middle half", null],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-ink-muted">{label}</dt>
              <dd className="tabular font-semibold text-ink">
                {label === "Middle half"
                  ? summary.p25 != null && summary.p75 != null
                    ? `${format(summary.p25)}–${format(summary.p75)}`
                    : "—"
                  : value != null
                    ? format(value)
                    : "—"}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-10 overflow-x-auto border border-rule bg-surface">
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <caption className="sr-only">
            {metricLabel(key, metric.label)} by {countyScope ? "county" : "town"}, {periodLabel(key, rankings.period)}
          </caption>
          <thead>
            <tr className="border-b-2 border-ink text-left">
              <th scope="col" className="eyebrow w-20 px-5 py-3 font-semibold">
                Rank
              </th>
              <th scope="col" className="eyebrow px-5 py-3 font-semibold">
                <button type="button" onClick={() => setSort("name")} className="eyebrow hover:text-ink" aria-pressed={sort === "name"}>
                  {countyScope ? "County" : "Town"}
                </button>
              </th>
              {!countyScope && (
                <th scope="col" className="eyebrow hidden px-5 py-3 font-semibold sm:table-cell">
                  County
                </th>
              )}
              <th scope="col" className="eyebrow px-5 py-3 text-right font-semibold">
                <button
                  type="button"
                  onClick={() => setSort(sort === "high" ? "low" : "high")}
                  className="eyebrow hover:text-ink"
                  aria-pressed={sort !== "name"}
                >
                  {perResident ? "Per 1,000" : "Value"} {sort === "high" ? "↓" : sort === "low" ? "↑" : ""}
                </button>
              </th>
              <th scope="col" className="w-[30%] px-5 py-3">
                <span className="sr-only">Relative to the highest</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.fips + row.name} className="border-b border-rule last:border-0 hover:bg-paper">
                <td className="tabular px-5 py-2.5 text-ink-faint">
                  {tiedRanks.has(row.rank) ? (
                    <>
                      <span aria-hidden="true">={row.rank}</span>
                      <span className="sr-only">Tied for {row.rank}</span>
                    </>
                  ) : (
                    row.rank
                  )}
                </td>
                <td className="px-5 py-2.5">
                  {countyScope ? (
                    <span className="text-ink">{row.name} County</span>
                  ) : (
                    <Link href={`/report/${row.fips}`} className="text-ink hover:text-accent hover:underline hover:underline-offset-4">
                      {row.name}
                    </Link>
                  )}
                  {row.provenance === "simulated" && <span className="ml-2 text-xs text-flag">Demo data</span>}
                </td>
                {!countyScope && <td className="hidden px-5 py-2.5 text-ink-muted sm:table-cell">{row.county}</td>}
                <td className="tabular px-5 py-2.5 text-right font-medium text-ink">
                  {format(row.compared_value)}
                  {perResident && <span className="block text-xs font-normal text-ink-faint">{formatValue(row.value, "count")} units</span>}
                </td>
                <td className="px-5 py-2.5">
                  <span aria-hidden="true" className="block h-1.5 rounded-full bg-paper">
                    <span
                      className="block h-1.5 rounded-full bg-series-1/70"
                      style={{ width: max > 0 ? `${Math.max(1, (row.compared_value / max) * 100)}%` : 0 }}
                    />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
