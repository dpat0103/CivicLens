"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { listLocations, type Location } from "@/lib/api";
import { Icon } from "@/components/Icon";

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
  // Loading derives from this instead of a state set inside the effect.
  const [resultsFor, setResultsFor] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const trimmed = query.trim();
  const active = trimmed.length >= 2;
  const loading = active && resultsFor !== trimmed;
  const listOpen = open && active && !loading;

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
          setFailed(false);
        })
        .catch(() => {
          if (cancelled) return;
          setFailed(true);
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

  useEffect(() => {
    if (listOpen) {
      containerRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    }
  }, [listOpen, highlighted]);

  // Filtered at render: `exclude` is a new array each render, so an effect on it would loop.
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
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown" && !listOpen) {
      setOpen(true);
      return;
    }
    if (!listOpen || visible.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((i) => (i + 1) % visible.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((i) => (i - 1 + visible.length) % visible.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      // The highlight can point past the end after a town is excluded.
      const choice = visible[highlighted] ?? visible[0];
      if (choice) go(choice);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor="municipality-search" className="sr-only">
        Search for a town
      </label>
      <Icon name="search" size={22} className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-accent" />
      <input
        ref={input}
        id="municipality-search"
        autoComplete="off"
        type="text"
        role="combobox"
        aria-expanded={listOpen}
        aria-controls={listOpen ? "municipality-results" : undefined}
        aria-activedescendant={listOpen && visible[highlighted] ? `option-${visible[highlighted].fips}` : undefined}
        aria-autocomplete="list"
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className={`w-full rounded-2xl border border-rule-strong bg-surface py-[1.1rem] pl-14 text-base text-ink shadow-[0_5px_18px_#14332a12] placeholder:text-ink-faint focus:border-accent ${mode === "navigate" ? "pr-16" : "pr-4"}`}
      />
      {mode === "navigate" && (
        <button type="button" className="absolute top-1/2 right-2 flex size-11 -translate-y-1/2 items-center justify-center rounded-xl bg-accent text-white hover:bg-accent-strong"
          aria-label="Search towns" onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (listOpen && visible[highlighted]) go(visible[highlighted]);
            else { input.current?.focus(); setOpen(true); }
          }}>
          <Icon name="arrow" size={22} />
        </button>
      )}
      {open && !active && (
        <p role="status" className="absolute z-30 mt-1 w-full rounded-xl bg-surface px-5 py-3 text-sm text-ink-muted shadow-lg">
          Type at least two letters to find a town.
        </p>
      )}
      {loading && open && <p role="status" className="absolute z-30 mt-1 w-full rounded-xl bg-surface px-5 py-3 text-sm shadow-lg">Searching…</p>}

      {listOpen && (
        <ul
          id="municipality-results"
          role="listbox"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-rule bg-surface shadow-lg shadow-ink/5"
        >
          {visible.length === 0 && (
            <li className="px-4 py-3 text-sm text-ink-muted">
              {failed ? "Town search is unavailable. Please try again in a moment." : `No town matches “${query.trim()}”.`}
            </li>
          )}
          {visible.map((loc, i) => (
            <li key={loc.fips} id={`option-${loc.fips}`} role="option" aria-selected={i === highlighted}>
              <button
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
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
