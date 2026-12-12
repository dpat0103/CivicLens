"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { listLocations, type Location } from "@/lib/api";
import { Callout, Container, PageIntro, inputClass } from "@/components/ui";

import { Icon } from "@/components/Icon";
import outlines from "@/lib/counties.json";

// Census county boundaries via US Atlas. See docs/design.md for the projection.
const countyNames = Object.keys(outlines).sort();
const colors = ["#20816f", "#c86337", "#4973a0", "#927243", "#8d5e86", "#457968"];
function countyColor(name: string) {
  return colors[countyNames.indexOf(name) % colors.length] ?? "var(--ink-muted)";
}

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
  const [showMap, setShowMap] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (initialLocations !== null) return;
    listLocations()
      .then(setLocations)
      .catch(() =>
        setError(
          "The town list didn’t load. The data server may be waking up. Try again in a minute.",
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

  const start = useRef<HTMLDivElement>(null);

  function revealResults() {
    if (start.current && start.current.getBoundingClientRect().top < 73) {
      start.current.scrollIntoView({ block: "start" });
    }
  }

  function chooseCounty(next: string) {
    setCounty(next);
    setShowMap(false);
    setHovered(null);
    revealResults();
  }

  function reset() {
    chooseCounty("All");
    setQuery("");
  }

  return (
    <main>
      <Container>
        <PageIntro kicker="Town directory" title="Explore New Jersey towns">
          Find a town by name or choose a county to see its local reports.
        </PageIntro>
      </Container>
      <div ref={start} className="scroll-mt-[73px]" />
      <div className="sticky top-[73px] z-20 border-y border-rule bg-surface shadow-sm shadow-ink/5">
        <Container className="flex flex-wrap items-center gap-3 py-3">
          <div className="relative min-w-[12rem] flex-1 max-sm:basis-full">
            <Icon name="search" className="absolute top-1/2 left-4 -translate-y-1/2 text-accent" />
            <input aria-label="Filter by name" type="search" value={query} onChange={(e) => { setQuery(e.target.value); setShowMap(false); revealResults(); }}
              placeholder="Search towns by name" className={`${inputClass} pl-12`} />
          </div>
          <select aria-label="County" value={county} onChange={(e) => chooseCounty(e.target.value)}
            className={`${inputClass} min-w-0 max-w-full sm:w-auto max-sm:flex-1`}>
            {counties.map((c) => <option key={c} value={c}>{c === "All" ? "All counties" : `${c} County`}</option>)}
          </select>
          <button aria-label="County map" aria-controls="county-map" aria-expanded={showMap}
            onClick={() => { setShowMap(!showMap); revealResults(); }} className="rounded-xl bg-accent-soft p-3 text-accent lg:hidden">
            <Icon name="map" />
          </button>
          <span className="tabular text-sm font-medium text-ink-muted sm:ml-2" aria-live="polite">
            {loading ? "Loading…" : `${visible.length.toLocaleString()} of ${locations.length.toLocaleString()}`}
          </span>
          {grouped.length > 1 && (
            <nav aria-label="Jump to letter" className="flex w-full gap-1 overflow-auto pb-1 sm:gap-2">
              {grouped.map(([letter]) => (
                <a key={letter} href={`#letter-${letter}`}
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-paper text-sm font-semibold text-accent hover:bg-accent hover:text-white">
                  {letter}
                </a>
              ))}
            </nav>
          )}
        </Container>
      </div>

      <Container className="mt-7 grid items-start gap-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside id="county-map" className={`rounded-2xl border border-[#cee0d7] bg-[#e8f2ec] p-5 lg:sticky lg:top-[235px] lg:block ${showMap ? "" : "hidden"}`}>
          <h2 className="serif text-center text-xl font-semibold">Browse by county</h2>
          <svg viewBox="0 0 670 1260" className="mx-auto my-4 h-[clamp(10rem,42vh,23rem)]" aria-label="New Jersey counties">
            {countyNames.map((name) => {
              const d = outlines[name as keyof typeof outlines];
              const available = counties.includes(name);
              const selected = county === name;
              return (
                <path key={name} d={d} fill={available ? countyColor(name) : "#bdd2c8"} stroke="var(--paper)" strokeWidth={6}
                  role={available ? "button" : undefined} aria-label={name} aria-pressed={available ? selected : undefined}
                  tabIndex={available ? 0 : undefined} className={available ? "cursor-pointer transition-opacity" : ""}
                  opacity={hovered === name || selected ? 1 : county !== "All" || hovered ? 0.35 : 0.86}
                  onMouseEnter={() => available && setHovered(name)} onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(name)} onBlur={() => setHovered(null)}
                  onClick={() => available && chooseCounty(selected ? "All" : name)}
                  onKeyDown={(event) => {
                    if (available && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      chooseCounty(selected ? "All" : name);
                    }
                  }} />
              );
            })}
          </svg>
          <p className="text-center text-sm font-semibold text-accent">
            {hovered || county !== "All" ? `${hovered ?? county} County` : "All counties"}
          </p>
        </aside>
        <div className="min-w-0">
          {error && <Callout tone="error">{error}</Callout>}
          {!loading && !error && !visible.length && (
            <div className="rounded-2xl border border-rule bg-surface px-5 py-10 text-center">
              <p>No town matches that search.</p>
              <button onClick={reset} className="mt-2 font-medium text-accent underline underline-offset-4">Clear filters</button>
            </div>
          )}
          <div className="space-y-9">
            {grouped.map(([letter, places]) => (
              <section key={letter} id={`letter-${letter}`} className="scroll-mt-[285px] sm:scroll-mt-[240px]">
                <h2 className="serif mb-3 flex items-center gap-4 text-3xl font-semibold text-accent after:h-px after:flex-1 after:bg-rule">
                  {letter}
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {places.map((loc) => (
                    <li key={loc.fips}>
                      <Link href={`/report/${loc.fips}`} prefetch={false}
                        className="group flex h-full items-center gap-3 rounded-xl border border-rule bg-surface p-4 transition hover:border-accent hover:shadow-sm">
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-current/10" style={{ color: countyColor(loc.county ?? "") }}>
                          <Icon name="pin" size={21} />
                        </span>
                        <span className="min-w-0 flex-1 wrap-anywhere">
                          <span className="block text-[17px] font-semibold leading-snug group-hover:text-accent">
                            {loc.name.replace(` (${loc.county} County)`, "")}
                          </span>
                          {loc.county && <span className="text-sm text-ink-faint">{loc.county} County</span>}
                        </span>
                        <Icon name="arrow" size={17} className="text-ink-faint group-hover:text-accent" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </Container>
    </main>
  );
}
