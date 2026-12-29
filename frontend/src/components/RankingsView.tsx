"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import Histogram, { valueColor } from "@/components/Histogram";
import { Icon } from "@/components/Icon";
import TownMap from "@/components/TownMap";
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
  const format = (v: number) => (perResident ? v.toFixed(2) : formatMetric(key, v, unit));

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

  // The Census codes describe limits. Keep those ranks and ties in the table,
  // but only use actual figures for the histogram and the bar length scale.
  const plotted = useMemo(() => rows.filter((r) => !cappedSide(key, r.value)), [rows, key]);
  const values = plotted.map((r) => r.compared_value);
  const min = Math.min(...values);
  const max = Math.max(...values);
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
    () => new Set(plotted.flatMap((r, i) => (activeCounty && r.county === activeCounty ? [i] : []))),
    [plotted, activeCounty],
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
  const title = metricLabel(key, metric.label);
  const period = periodLabel(key, rankings.period);

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1 sm:max-w-md">
          <label htmlFor="metric" className="eyebrow">Indicator</label>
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
          <div className="sm:w-52">
            <label htmlFor="county" className="eyebrow">County</label>
            <select
              id="county"
              value={activeCounty}
              onChange={(e) => chooseCounty(e.target.value)}
              className={`mt-1.5 ${inputClass}`}
            >
              <option value="">All counties</option>
              {counties.map((c) => <option key={c} value={c}>{c} County</option>)}
            </select>
          </div>
        )}
        <button type="button" onClick={download} className={`${buttonClass.secondary} sm:ml-auto`}>
          <Icon name="download" />
          Download CSV
        </button>
      </div>

      <section className="mt-6 grid rounded-2xl border border-rule bg-surface shadow-sm lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 p-5 sm:p-7">
          <p className="eyebrow">New Jersey · {period} · {rows.length} {peers}</p>
          <h2 className="serif mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {title}
            {perResident && <span className="text-ink-muted"> per 1,000 residents</span>}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">
            {METRICS[key]?.note} {countyScope && "BLS publishes these figures by county."}
          </p>
          {rows.some((row) => row.provenance === "simulated") && (
            <p className="mt-2 text-sm font-medium text-flag">Includes demonstration data</p>
          )}
          <div className="mt-6">
            <Histogram
              values={values}
              highlighted={highlighted}
              format={format}
              unit={perResident ? "per 1,000" : unit}
              highlightLabel={activeCounty ? `${activeCounty} County` : undefined}
              noun={peers}
            />
          </div>
        </div>
        <dl className="tabular flex flex-col justify-center gap-3 rounded-b-2xl bg-ink p-5 text-white sm:p-7 lg:rounded-l-none lg:rounded-r-2xl">
          <div className="mb-1 border-b border-white/25 pb-4">
            <dt className="text-sm text-white/85">Statewide median</dt>
            <dd className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              {summary.median != null ? format(summary.median) : "—"}
            </dd>
          </div>
          {([
            ["Highest", summary.max != null ? format(summary.max) : "—"],
            ["Middle half", summary.p25 != null && summary.p75 != null ? `${format(summary.p25)} – ${format(summary.p75)}` : "—"],
            ["Lowest", summary.min != null ? format(summary.min) : "—"],
          ] as const).map(([label, value]) => (
            <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-sm">
              <dt className="text-white/85">{label}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {capped.length > 0 && (
        <p className="mt-4 rounded-lg bg-flag-soft px-4 py-3 text-sm leading-relaxed text-flag">
          {capped.map(({ count, label }) => (
            <span key={label}>
              {count} {count === 1 ? "town is" : "towns are"} at the Census limit of {label}
              {count > 1 ? " and share a rank. " : ". "}
            </span>
          ))}
          {CAP_NOTE} The chart and bars exclude towns at Census limits.
        </p>
      )}

      {!countyScope && <TownMap
        rows={rows}
        county={activeCounty}
        title={perResident ? `${title} per 1,000 residents` : title}
        format={format}
      />}

      <div className="mt-9 mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {activeCounty ? `${activeCounty} County` : countyScope ? "All counties" : "All towns"}
        </h2>
        <p className="tabular text-sm text-ink-muted" aria-live="polite">
          {visible.length} of {rows.length} {peers} · Statewide ranks
        </p>
      </div>
      <div className="rounded-2xl border border-rule bg-surface">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <caption className="sr-only">
            {title} by {countyScope ? "county" : "town"}, {period}
          </caption>
          <thead>
            <tr className="bg-accent-soft text-left font-semibold text-accent-strong [&>th]:px-2 [&>th]:py-3 sm:[&>th]:px-5">
              <th scope="col" className="w-14 rounded-tl-2xl sm:w-24">Rank</th>
              <th scope="col" aria-sort={sort === "name" ? "ascending" : undefined}>
                <button type="button" onClick={() => setSort("name")} className="hover:underline">
                  {countyScope ? "County" : "Town"} <span aria-hidden="true">{sort === "name" ? "↑" : "↕"}</span>
                </button>
              </th>
              {!countyScope && <th scope="col" className="hidden sm:table-cell">County</th>}
              <th
                scope="col"
                aria-sort={sort === "high" ? "descending" : sort === "low" ? "ascending" : undefined}
                className="rounded-tr-2xl text-right sm:rounded-none"
              >
                <button
                  type="button"
                  onClick={() => setSort(sort === "high" ? "low" : "high")}
                  className="whitespace-nowrap hover:underline"
                >
                  {perResident ? "Per 1,000" : "Value"} <span aria-hidden="true">{sort === "high" ? "↓" : sort === "low" ? "↑" : "↕"}</span>
                </button>
              </th>
              <th scope="col" className="hidden w-[28%] rounded-tr-2xl sm:table-cell">
                <span className="sr-only">Relative to the highest uncapped value</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const bar = cappedSide(key, row.value) ? (
                <span className="text-xs font-medium text-flag">Census limit</span>
              ) : (
                <span aria-hidden="true" className="block h-2 rounded-full bg-rule/60">
                  <span
                    className={`block h-full rounded-full ${valueColor(row.compared_value, min, max)}`}
                    style={{ width: max > 0 ? `${(row.compared_value / max) * 100}%` : 0 }}
                  />
                </span>
              );
              return (
                <tr
                  key={row.fips}
                  className="hover:bg-paper [&>td]:px-2 [&>td]:py-3 sm:[&>td]:px-5 [&:not(:last-child)>td]:border-b [&:not(:last-child)>td]:border-rule"
                >
                  <td className="tabular text-ink-muted">
                    {tiedRanks.has(row.rank) ? (
                      <>
                        <span aria-hidden="true">={row.rank}</span>
                        <span className="sr-only">Tied for {row.rank}</span>
                      </>
                    ) : row.rank}
                  </td>
                  <td className="font-medium [overflow-wrap:anywhere]">
                    {countyScope ? (
                      <span>{row.name} County</span>
                    ) : (
                      <>
                        <Link href={`/report/${row.fips}`} className="text-accent-strong hover:underline hover:underline-offset-4">
                          {row.name}
                        </Link>
                        {row.county && <span className="mt-0.5 block text-xs font-normal text-ink-muted sm:hidden">{row.county} County</span>}
                      </>
                    )}
                    {row.provenance === "simulated" && <span className="ml-2 text-xs text-flag">Demo data</span>}
                  </td>
                  {!countyScope && <td className="hidden text-ink-muted sm:table-cell">{row.county}</td>}
                  <td className="tabular text-right font-semibold text-ink">
                    {format(row.compared_value)}
                    {perResident && <span className="block text-xs font-normal text-ink-faint">{formatValue(row.value, "count")} units</span>}
                    <span className="mt-2 block sm:hidden">{bar}</span>
                  </td>
                  <td className="hidden sm:table-cell">{bar}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
