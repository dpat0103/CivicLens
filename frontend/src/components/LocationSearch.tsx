"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { listLocations, type Location } from "@/lib/api";
import { inputClass } from "@/components/ui";

type Props = {
  /** "navigate" opens the town's report; "select" passes it to onSelect. */
  mode?: "navigate" | "select";
  onSelect?: (loc: Location) => void;
  placeholder?: string;
  /** FIPS codes to leave out of the results. */
  exclude?: string[];
};

export default function LocationSearch({
  mode = "navigate",
  onSelect,
  placeholder = "Search for a town",
  exclude = [],
}: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Location[]>([]);
  // The query the current results belong to. Loading is derived from it
  // rather than set inside the effect, which would cascade renders.
  const [resultsFor, setResultsFor] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();
  const active = trimmed.length >= 2;
  const loading = active && resultsFor !== trimmed;
  const listOpen = open && active;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      listLocations(trimmed)
        .then((rows) => {
          if (cancelled) return;
          setResults(rows.slice(0, 20));
          setResultsFor(trimmed);
          setHighlighted(0);
          setOpen(true);
        })
        .catch(() => {
          if (cancelled) return;
          setResults([]);
          setResultsFor(trimmed);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, trimmed]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Applied here rather than in the fetch effect. `exclude` is an array
  // prop, so it is a new identity on every render; depending on it in an
  // effect that calls setState loops forever.
  const visible = results.filter((r) => !exclude.includes(r.fips)).slice(0, 8);

  function go(loc: Location) {
    setOpen(false);
    setQuery("");
    if (mode === "select") {
      onSelect?.(loc);
      return;
    }
    router.push(`/report/${loc.fips}`);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!listOpen || visible.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((i) => (i + 1) % visible.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((i) => (i - 1 + visible.length) % visible.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      // `visible` can shrink when a municipality is excluded after being
      // added, leaving the highlight index past the end of the list.
      const choice = visible[highlighted] ?? visible[0];
      if (choice) go(choice);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor="municipality-search" className="sr-only">
        Search for a town
      </label>
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint"
      >
        <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <input
        id="municipality-search"
        type="text"
        role="combobox"
        aria-expanded={listOpen}
        aria-controls="municipality-results"
        aria-autocomplete="list"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className={`${inputClass} py-3 pl-10 text-base`}
      />

      {loading && !listOpen && (
        <p className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-ink-faint">
          Searching…
        </p>
      )}

      {listOpen && (
        <ul
          id="municipality-results"
          role="listbox"
          className="absolute z-30 mt-1 w-full overflow-hidden rounded-sm border border-rule bg-surface shadow-lg shadow-ink/5"
        >
          {visible.length === 0 && (
            <li className="px-4 py-3 text-sm text-ink-muted">
              No town matches “{query.trim()}”.
            </li>
          )}
          {visible.map((loc, i) => (
            <li key={loc.fips} role="option" aria-selected={i === highlighted}>
              <button
                onMouseEnter={() => setHighlighted(i)}
                onClick={() => go(loc)}
                className={`flex w-full items-baseline justify-between gap-3 px-4 py-2.5 text-left text-sm ${
                  i === highlighted
                    ? "bg-accent-soft text-ink"
                    : "text-ink-muted"
                }`}
              >
                <span>{loc.name}</span>
                <span className="shrink-0 text-xs text-ink-faint">
                  {loc.county}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
