"use client";

import { useState } from "react";

interface Bin {
  from: number;
  to: number;
  total: number;
  highlighted: number;
}

const BIN_COUNT = 24;
const HEIGHT = 120;

/**
 * Distribution of every town's value. When a county is selected its towns
 * are drawn in the accent colour on top of the statewide bars.
 */
export default function Histogram({
  values,
  highlighted,
  format,
  highlightLabel,
  noun = "towns",
}: {
  values: number[];
  highlighted: Set<number>;
  format: (value: number) => string;
  highlightLabel?: string;
  noun?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = (max - min) / BIN_COUNT || 1;
  const bins: Bin[] = Array.from({ length: BIN_COUNT }, (_, i) => ({
    from: min + i * width,
    to: min + (i + 1) * width,
    total: 0,
    highlighted: 0,
  }));
  values.forEach((value, index) => {
    const bin = bins[Math.min(BIN_COUNT - 1, Math.floor((value - min) / width))];
    bin.total += 1;
    if (highlighted.has(index)) bin.highlighted += 1;
  });
  const tallest = Math.max(...bins.map((b) => b.total));
  const active = hover != null ? bins[hover] : null;

  return (
    <figure>
      <div className="relative" style={{ height: HEIGHT }}>
        <div className="absolute inset-0 flex items-end gap-[2px]" onMouseLeave={() => setHover(null)}>
          {bins.map((bin, i) => (
            <div
              key={i}
              className="relative flex h-full flex-1 items-end"
              onMouseEnter={() => setHover(i)}
              aria-hidden="true"
            >
              <div
                className={`w-full rounded-t-[3px] ${hover === i ? "bg-seq-3" : "bg-seq-2"}`}
                style={{ height: bin.total ? `${Math.max(2, (bin.total / tallest) * 100)}%` : 0 }}
              />
              {bin.highlighted > 0 && (
                <div
                  className="absolute inset-x-0 bottom-0 rounded-t-[3px] bg-accent"
                  style={{ height: `${Math.max(2, (bin.highlighted / tallest) * 100)}%` }}
                />
              )}
            </div>
          ))}
        </div>
        {active && (
          <div className="pointer-events-none absolute -top-2 right-0 border border-rule bg-surface px-2.5 py-1.5 text-xs shadow-sm">
            <div className="tabular text-ink-faint">
              {format(active.from)} – {format(active.to)}
            </div>
            <div className="text-ink">
              <span className="font-semibold">{active.total}</span> {noun}
              {highlightLabel && active.highlighted > 0 && (
                <span className="text-ink-muted">
                  {" "}
                  · {active.highlighted} in {highlightLabel}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="tabular mt-1.5 flex justify-between border-t border-rule-strong pt-1.5 text-xs text-ink-faint">
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
    </figure>
  );
}
