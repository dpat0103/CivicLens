"use client";

import { useRef, useState } from "react";

const BIN_COUNT = 24;
const COLORS = ["bg-seq-1", "bg-seq-2", "bg-seq-3", "bg-seq-4", "bg-seq-5"];

function binIndex(value: number, min: number, max: number) {
  if (min === max) return 0;
  return Math.min(BIN_COUNT - 1, Math.floor(((value - min) / (max - min)) * BIN_COUNT));
}

function binColor(index: number) {
  return COLORS[Math.floor((index * COLORS.length) / BIN_COUNT)];
}

// A town keeps its statewide colour when the table is filtered or sorted.
export function valueColor(value: number, min: number, max: number) {
  return binColor(binIndex(value, min, max));
}

export default function Histogram({
  values,
  highlighted,
  format,
  unit,
  highlightLabel,
  noun,
}: {
  values: number[];
  highlighted: Set<number>;
  format: (value: number) => string;
  unit: string | null;
  highlightLabel?: string;
  noun: "towns" | "counties";
}) {
  const [active, setActive] = useState<number | null>(null);
  const control = useRef<HTMLInputElement>(null);
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) {
    return <p className="py-4 text-ink-muted">Only one uncapped value · {format(min)}</p>;
  }

  const width = (max - min) / BIN_COUNT;
  // Bin boundaries can be much closer together than the display precision
  // used for a single observation, especially for rates and commute times.
  const numbers = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: Math.max(2, Math.ceil(-Math.log10(width)) + 1),
  });
  function edge(value: number) {
    const n = numbers.format(value);
    if (unit === "$") return `$${n}`;
    if (unit === "%") return `${n}%`;
    if (unit === "years") return `${n} yrs`;
    if (unit === "min") return `${n} min`;
    return n;
  }
  const bins = Array.from({ length: BIN_COUNT }, () => ({ total: 0, highlighted: 0 }));
  values.forEach((value, index) => {
    const bin = bins[binIndex(value, min, max)];
    bin.total += 1;
    if (highlighted.has(index)) bin.highlighted += 1;
  });
  const tallest = Math.max(...bins.map((b) => b.total));
  const ticks = tallest > 1 ? [tallest, Math.floor(tallest / 2)] : [tallest];

  function describe(i: number) {
    const { total, highlighted } = bins[i];
    const label = total === 1 ? (noun === "towns" ? "town" : "county") : noun;
    const from = edge(min + i * width);
    const to = edge(i === BIN_COUNT - 1 ? max : min + (i + 1) * width);
    const rate = unit === "per 1,000" ? " per 1,000 residents" : "";
    const local = highlightLabel ? ` · ${highlighted} in ${highlightLabel}` : "";
    return `${from} – ${to}${rate} · ${total} ${label}${local}`;
  }

  return (
    <figure>
      <figcaption className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
        Number of {noun}
        {highlightLabel && (
          <span className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm bg-ink" />
            {highlightLabel}
          </span>
        )}
      </figcaption>
      <div className="relative ml-8">
        {ticks.map((tick) => (
          <div
            key={tick}
            aria-hidden="true"
            className="absolute inset-x-0 border-t border-dashed border-rule-strong"
            style={{ top: `${(1 - tick / tallest) * 100}%` }}
          >
            <span className="tabular absolute -left-8 w-6 -translate-y-1/2 text-right text-xs text-ink-muted">{tick}</span>
          </div>
        ))}
        <input
          ref={control}
          className="peer sr-only"
          type="range"
          aria-label="Explore value ranges"
          aria-valuetext={describe(active ?? 0)}
          min={0}
          max={BIN_COUNT - 1}
          value={active ?? 0}
          onChange={(e) => setActive(e.currentTarget.valueAsNumber)}
          onFocus={() => setActive(0)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => { if (e.key === "Escape") setActive(null); }}
        />
        <div
          aria-hidden="true"
          className="relative flex h-32 border-b border-rule-strong peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-accent"
          onMouseLeave={() => setActive(null)}
        >
          {bins.map((bin, i) => (
            <div
              key={i}
              className={`relative flex flex-1 items-end px-px sm:px-0.5 ${active === i ? "bg-accent-soft" : ""}`}
              onPointerEnter={() => setActive(i)}
              onPointerDown={(event) => {
                event.preventDefault();
                control.current?.focus({ preventScroll: true });
                setActive(i);
              }}
            >
              <div
                className={`relative w-full rounded-t-sm ${binColor(i)} ${active === i ? "outline-2 outline-ink" : ""}`}
                style={{ height: `${(bin.total / tallest) * 100}%` }}
              >
                {bin.highlighted > 0 && (
                  <div
                    className="absolute inset-x-0 bottom-0 min-h-0.5 rounded-t-sm bg-ink"
                    style={{ height: `${(bin.highlighted / bin.total) * 100}%` }}
                  />
                )}
              </div>
            </div>
          ))}
        </div>
        {active != null && (
          <div
            aria-hidden="true"
            className="tabular pointer-events-none absolute inset-x-0 bottom-full mb-1 w-fit max-w-full rounded-md bg-ink px-3 py-2 text-xs font-medium text-white shadow-sm"
          >
            {describe(active)}
          </div>
        )}
      </div>
      <div className="tabular ml-8 mt-2 flex justify-between text-xs font-medium text-ink-muted">
        <span>{edge(min)}</span>
        <span>{edge(max)}</span>
      </div>
    </figure>
  );
}
