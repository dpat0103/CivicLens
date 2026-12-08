"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { listLocations, type Location } from "@/lib/api";
import { Callout, Container, PageHeader, inputClass } from "@/components/ui";

/**
 * The A–Z town list. `initialLocations` comes from the server render; it is
 * null only when the API was too slow to wait for, and then the browser
 * fetches the list itself.
 */
export default function PlacesDirectory({ initialLocations }: { initialLocations: Location[] | null }) {
  const [locations, setLocations] = useState<Location[]>(initialLocations ?? []);
  const [loading, setLoading] = useState(initialLocations === null);
  const [error, setError] = useState<string | null>(null);
  const [county, setCounty] = useState("All");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (initialLocations !== null) return;
    listLocations()
      .then(setLocations)
      .catch(() =>
        setError(
          "The town list didn’t load. The data server may be waking up; try again in a minute.",
        ),
      )
      .finally(() => setLoading(false));
  }, [initialLocations]);

  const counties = useMemo(() => {
    const set = new Set(
      locations.map((l) => l.county).filter((c): c is string => Boolean(c)),
    );
    return ["All", ...Array.from(set).sort()];
  }, [locations]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return locations.filter((l) => {
      if (county !== "All" && l.county !== county) return false;
      if (q && !l.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [locations, county, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, Location[]>();
    for (const loc of visible) {
      const letter = loc.name[0]?.toUpperCase() ?? "#";
      const bucket = map.get(letter);
      if (bucket) bucket.push(loc);
      else map.set(letter, [loc]);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [visible]);

  return (
    <main>
      <PageHeader
        eyebrow="Towns"
        title="New Jersey municipalities"
        dek="Open a report for any of the state's 564 cities, boroughs, townships, towns and villages."
      />

      <div className="sticky top-14 z-20 border-b border-rule bg-paper/95 backdrop-blur">
        <Container className="flex flex-wrap items-end gap-4 py-4">
          <div className="min-w-[14rem] flex-1">
            <label htmlFor="place-search" className="eyebrow">
              Name
            </label>
            <input
              id="place-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by name"
              className={`mt-1.5 ${inputClass}`}
            />
          </div>
          <div>
            <label htmlFor="county-filter" className="eyebrow">
              County
            </label>
            <select
              id="county-filter"
              value={county}
              onChange={(e) => setCounty(e.target.value)}
              className={`mt-1.5 ${inputClass} pr-8`}
            >
              {counties.map((c) => (
                <option key={c} value={c}>
                  {c === "All" ? "All 21 counties" : `${c} County`}
                </option>
              ))}
            </select>
          </div>
          <p className="tabular pb-2.5 text-sm text-ink-faint" aria-live="polite">
            {loading ? "Loading…" : `${visible.length.toLocaleString()} of ${locations.length.toLocaleString()}`}
          </p>
        </Container>
        {grouped.length > 1 && (
          <Container className="hidden pb-3 md:block">
            <nav aria-label="Jump to letter" className="flex flex-wrap gap-1 text-xs">
              {grouped.map(([letter]) => (
                <a
                  key={letter}
                  href={`#letter-${letter}`}
                  className="flex h-6 w-6 items-center justify-center rounded-sm text-ink-muted hover:bg-surface hover:text-ink"
                >
                  {letter}
                </a>
              ))}
            </nav>
          </Container>
        )}
      </div>

      <Container className="py-10">
        {error && <Callout tone="error">{error}</Callout>}

        {!loading && !error && visible.length === 0 && (
          <div className="border border-rule bg-surface px-5 py-10 text-center">
            <p className="text-ink">No town matches that search.</p>
            <button
              onClick={() => {
                setQuery("");
                setCounty("All");
              }}
              className="mt-2 text-sm font-medium text-accent underline underline-offset-4"
            >
              Clear filters
            </button>
          </div>
        )}

        <div className="space-y-10">
          {grouped.map(([letter, places]) => (
            <section key={letter} id={`letter-${letter}`} className="scroll-mt-44">
              <h2 className="serif border-b border-ink pb-1.5 text-lg font-semibold text-ink">{letter}</h2>
              <ul className="mt-2 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
                {places.map((loc) => (
                  <li key={loc.fips}>
                    <Link
                      href={`/report/${loc.fips}`}
                      className="group flex items-baseline justify-between gap-3 border-b border-rule py-2.5"
                    >
                      <span className="text-ink group-hover:text-accent group-hover:underline group-hover:underline-offset-4">
                        {loc.name}
                      </span>
                      <span className="shrink-0 text-xs text-ink-faint">{loc.county}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Container>
    </main>
  );
}
