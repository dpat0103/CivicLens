"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { RankingRow } from "@/lib/api";
import { quantileBreaks } from "@/lib/quantiles";

type MapData = { width: number; height: number; outline: string; towns: Record<string, string> };

const COLORS = [1, 2, 3, 4, 5].map((n) => `var(--seq-${n})`);
const NO_VALUE = "var(--rule)";

export default function TownMap({
  rows,
  county,
  title,
  format,
}: {
  rows: RankingRow[];
  county: string;
  title: string;
  format: (value: number) => string;
}) {
  const router = useRouter();
  const [map, setMap] = useState<MapData | null>(null);
  const [failed, setFailed] = useState(false);

  // The shapes are large and only this figure needs them, so they load separately.
  useEffect(() => {
    let current = true;
    import("@/data/town-map.json")
      .then((module) => {
        if (current) setMap(module.default as MapData);
      })
      // A redeploy can remove the old chunk while the page is still open.
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, []);

  const byFips = useMemo(() => new Map(rows.map((row) => [row.fips, row])), [rows]);
  // Bounds that print the same, such as rounded rates, would label two classes alike.
  const breaks = quantileBreaks(rows.map((row) => row.compared_value)).filter(
    (bound, i, all) => i === 0 || format(bound) !== format(all[i - 1]),
  );
  const color = (value: number) => {
    const index = breaks.filter((bound) => value > bound).length;
    return COLORS[breaks.length ? Math.round((index * (COLORS.length - 1)) / breaks.length) : 2];
  };

  if (!rows.length || failed) return null;

  const legend = breaks.length
    ? [
        { label: `${format(breaks[0])} or less`, fill: color(breaks[0]) },
        ...breaks.slice(1).map((bound, i) => ({
          label: `Over ${format(breaks[i])}, to ${format(bound)}`,
          fill: color(bound),
        })),
        { label: `Over ${format(breaks[breaks.length - 1])}`, fill: COLORS[COLORS.length - 1] },
      ]
    : [{ label: format(rows[0].compared_value), fill: color(rows[0].compared_value) }];
  const missing = map !== null && Object.keys(map.towns).some((fips) => !byFips.has(fips));

  return (
    <figure className="mt-9 grid items-center gap-6 rounded-2xl border border-rule bg-surface p-5 sm:grid-cols-[minmax(0,1fr)_16rem] sm:p-7">
      <div className="flex min-h-[20rem] justify-center">
        {map && (
          <svg
            viewBox={`-4 -4 ${map.width + 8} ${map.height + 8}`}
            className="max-h-[36rem] w-full"
            role="img"
            aria-label={`Map of New Jersey towns shaded by ${title}. The table below lists the values.`}
          >
            {Object.entries(map.towns).map(([fips, shape]) => {
              const row = byFips.get(fips);
              return (
                <path
                  key={fips}
                  d={shape}
                  fill={row ? color(row.compared_value) : NO_VALUE}
                  fillRule="evenodd"
                  stroke="var(--surface)"
                  strokeWidth={0.8}
                  opacity={county && row?.county !== county ? 0.2 : 1}
                  className={row ? "cursor-pointer hover:stroke-ink hover:[stroke-width:4]" : undefined}
                  onClick={row ? () => router.push(`/report/${fips}`) : undefined}
                >
                  <title>{row ? `${row.name}: ${format(row.compared_value)}` : "Not reported"}</title>
                </path>
              );
            })}
            <path d={map.outline} fill="none" stroke="var(--rule-strong)" strokeWidth={2} />
          </svg>
        )}
      </div>
      <figcaption>
        <p className="eyebrow">Map</p>
        <p className="mt-1 font-semibold text-ink">{title}</p>
        <p className="mt-1 text-sm text-ink-muted">
          Shades aim to hold a fifth of the towns statewide; tied values share one. Select a town to open its report.
        </p>
        <ul className="tabular mt-4 space-y-2 text-sm">
          {[...legend, ...(missing ? [{ label: "Not reported", fill: NO_VALUE }] : [])].map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded" style={{ background: item.fill }} />
              {item.label}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
