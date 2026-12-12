"use client";

import { useEffect, useState } from "react";
import LocationSearch from "@/components/LocationSearch";
import CompareTable, { townColors } from "@/components/CompareTable";
import { Icon } from "@/components/Icon";
import { Callout, Container, PageIntro } from "@/components/ui";
import {
  compareLocations,
  getLocationsByFips,
  type Location,
  type CompareResponse,
  ApiError,
} from "@/lib/api";

// Past this, a pending request is most likely waiting for the free API host
// to wake (20–60 seconds), so the page says so.
const SLOW_MS = 4000;

/**
 * `initialFips` comes from ?fips=…, so a shared link never flashes the empty
 * state. The server passes the towns and comparison when the API answered in
 * time; otherwise the browser restores the link and shows its progress.
 */
export default function CompareView({
  initialFips,
  initialSelected,
  initialData = null,
}: {
  initialFips: string[];
  initialSelected?: Location[];
  initialData?: CompareResponse | null;
}) {
  const [selected, setSelected] = useState<Location[]>(initialSelected ?? []);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(initialFips.length > 0 && !initialSelected);
  // Which pending operation has been running longer than SLOW_MS.
  const [slowFor, setSlowFor] = useState<string | null>(null);
  // Tagged with the selection it belongs to; loading and staleness derive from the tag.
  const [outcome, setOutcome] = useState<{
    key: string;
    data: CompareResponse | null;
    error: string | null;
  }>(() =>
    initialSelected && initialData
      ? { key: initialSelected.map((l) => l.fips).join(","), data: initialData, error: null }
      : { key: "", data: null, error: null },
  );

  const initialKey = initialSelected ? "" : initialFips.join(",");
  useEffect(() => {
    if (!initialKey) return;
    const wanted = initialKey.split(",");
    let cancelled = false;
    getLocationsByFips(wanted)
      .then((found) => {
        if (cancelled) return;
        const byFips = new Map(found.map((l) => [l.fips, l]));
        const restored = wanted.map((f) => byFips.get(f)).filter((l): l is Location => Boolean(l));
        if (restored.length !== wanted.length) setRestoreError("Some towns in this link could not be found.");
        setSelected((current) => current.length ? current : restored);
      })
      .catch(() => {
        if (!cancelled) setRestoreError("CivicLens couldn’t load the towns in this link. Reload or search for them below.");
      })
      .finally(() => {
        if (!cancelled) setRestoring(false);
      });
    return () => { cancelled = true; };
  }, [initialKey]);

  const selectionKey = selected.map((s) => s.fips).join(",");
  const ready = selected.length >= 2;
  const current = ready && outcome.key === selectionKey;
  const loading = ready && !current;
  const data = current ? outcome.data : null;
  const error = current ? outcome.error : null;

  const pending = restoring ? "restore" : loading ? selectionKey : null;
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setSlowFor(pending), SLOW_MS);
    return () => clearTimeout(timer);
  }, [pending]);
  const slow = pending !== null && slowFor === pending;

  useEffect(() => {
    if (!ready || current) return;
    let cancelled = false;
    compareLocations(selectionKey.split(","))
      .then((result) => {
        if (!cancelled) setOutcome({ key: selectionKey, data: result, error: null });
      })
      .catch((e) => {
        if (cancelled) return;
        setOutcome({
          key: selectionKey,
          data: null,
          error:
            e instanceof ApiError
              ? e.message
              : "CivicLens is having trouble loading this comparison. Please try again in a minute.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [ready, current, selectionKey]);

  function addLocation(loc: Location) {
    if (selected.some((s) => s.fips === loc.fips) || selected.length >= 6) return;
    updateSelection([...selected, loc]);
  }

  function removeLocation(fips: string) {
    updateSelection(selected.filter((s) => s.fips !== fips));
  }

  function updateSelection(locations: Location[]) {
    setSelected(locations);
    setRestoreError(null);
    const search = new URLSearchParams(locations.map((loc) => ["fips", loc.fips]));
    window.history.replaceState(null, "", search.size ? `/compare?${search}` : "/compare");
  }

  const full = selected.length >= 6;

  return (
    <main>
      <Container className="pb-14">
        <PageIntro kicker="Side by side" title="Compare towns">
          Choose two to six New Jersey towns to compare rent, income, taxes and commute times.
        </PageIntro>

        <section aria-label="Town selection" className="rounded-2xl border border-rule bg-accent-soft p-4 sm:p-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-6">
            <div className="flex items-center justify-between gap-3 md:justify-start">
              <h2 className="serif text-xl font-semibold tracking-tight sm:text-2xl">Your towns</h2>
              <span className="tabular rounded-full bg-surface px-3 py-1 text-sm font-medium text-accent">
                {selected.length} of 6
              </span>
            </div>
            {full ? (
              <p className="text-sm text-ink-muted">Remove a town to add another.</p>
            ) : (
              <div className="min-w-0 flex-1">
                <LocationSearch
                  mode="select"
                  onSelect={addLocation}
                  exclude={selected.map((s) => s.fips)}
                  placeholder={selected.length ? "Add another town" : "Add a town"}
                />
              </div>
            )}
          </div>

          {selected.length > 0 && (
            <ul className="mt-4 flex flex-wrap items-center gap-2">
              {selected.map((loc, i) => (
                <li
                  key={loc.fips}
                  className="flex max-w-full items-center gap-2 rounded-xl border border-rule bg-surface py-1 pl-3.5 pr-1 text-sm"
                >
                  <span aria-hidden="true" className={`size-3 shrink-0 rounded-full ${townColors[i]}`} />
                  <span className="font-semibold">{loc.name}</span>
                  {loc.county && !loc.name.includes(`(${loc.county} County)`) && (
                    <span className="text-xs text-ink-faint">{loc.county}</span>
                  )}
                  <button
                    onClick={() => removeLocation(loc.fips)}
                    aria-label={`Remove ${loc.name}`}
                    className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-paper hover:text-unfavourable"
                  >
                    <Icon name="close" size={17} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {restoring && selected.length === 0 && (
            <p className="mt-4 text-ink-muted" role="status">Loading the towns in this link…</p>
          )}
          {!restoring && selected.length === 0 && (
            <p className="mt-4 text-sm text-ink-muted">
              Add a town to start, or try Montclair and Bloomfield from the home page.
            </p>
          )}
          {selected.length === 1 && (
            <p className="mt-3 text-sm text-ink-muted">Add one more to see the comparison.</p>
          )}
        </section>

        {(error || restoreError) && (
          <Callout tone="error" className="mt-6">{error || restoreError}</Callout>
        )}
        {loading && (
          <p className="mt-6 text-ink-muted" role="status">Loading comparison…</p>
        )}
        {slow && (
          <p className="mt-2 max-w-xl text-sm text-ink-faint">
            The data server sleeps when idle and is waking up. This can take up to a minute.
          </p>
        )}

        {!restoring && selected.length === 0 && <Examples />}
        {data && (
          <section className="mt-8">
            <h2 className="serif text-2xl font-semibold tracking-tight">Town indicators</h2>
            <p className="mt-2 mb-4 text-sm leading-relaxed text-ink-muted">
              Bars run from zero to the highest figure in each row. They appear when all towns report
              uncapped values for the same period.
            </p>
            <CompareTable data={data} />
            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-ink-muted">
              Changes appear only when every town has the same baseline period. Census changes compare
              five-year windows that do not overlap. Employment figures cover the entire county.
            </p>
          </section>
        )}
      </Container>
    </main>
  );
}

const examples = [
  {
    county: "Essex",
    pair: "Montclair & Bloomfield",
    href: "?fips=3401347500&fips=3401306260",
    color: "text-series-1",
    windows: "M46 71h4v5h-4zM89 71h4v6h-4zM132 76h4v7h-4zM216 76h5v6h-5zM235 76h5v6h-5z",
    skyline: "M30 94V76L48 61L66 76V94H76V67H85L91 42L97 67H105V94H117V80L134 65L151 80V94H210V74L228 58L246 74V94Z",
  },
  {
    county: "Hudson",
    pair: "Hoboken & Jersey City",
    href: "?fips=3401732250&fips=3401736000",
    color: "text-series-3",
    windows: "M27 65h12v3H27zM27 72h12v3H27zM61 51h4v21h-4zM70 51h4v21h-4zM79 51h3v21h-3zM111 58h6v3h-6zM111 65h6v3h-6zM205 54h12v3h-12zM205 61h12v3h-12zM240 41h3v25h-3zM247 41h3v25h-3zM277 68h8v4h-8z",
    skyline: "M0 94V78H22V60H44V80H56V45H68V38H76V45H87V70H106V53H122V94H178V71H200V48H221V64H235V36H240V29H250V36H255V80H271V63H300V94Z",
  },
  {
    county: "Mercer",
    pair: "Princeton & Trenton",
    href: "?fips=3402160900&fips=3402174000",
    color: "text-series-2",
    windows: "M92 67h33v3H92zM94 73h4v12h-4zM102 73h4v12h-4zM110 73h4v12h-4zM118 73h4v12h-4zM229 63h4v6h-4z",
    skyline: "M44 94V72H86V61H93Q94 43 106 41V34H111V41Q124 43 125 61H132V72H172V94H211V71L231 54L251 71V94Z",
  },
];

function Examples() {
  return (
    <section className="mt-10">
      <h2 className="serif mb-5 text-2xl font-semibold tracking-tight sm:text-3xl">Try a comparison</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {examples.map(({ county, pair, href, color, skyline, windows }) => (
          <a
            key={county}
            href={href}
            className="group overflow-hidden rounded-2xl border border-rule bg-surface transition hover:border-accent hover:shadow-md"
          >
            <svg viewBox="0 0 300 104" aria-hidden="true" className={`w-full ${color}`} fill="currentColor">
              <rect width="300" height="104" opacity=".1" />
              <circle cx="170" cy="44" r="23" className="fill-amber-400" />
              <path d="M0 61Q44 27 131 69T300 43V104H0Z" opacity=".26" />
              <path d="M0 77Q62 97 160 72T300 66V104H0Z" opacity=".54" />
              <path d="M26 26q6 -6 12 0q9 -15 22 0h12l-9 2H16zM207 21q8 -10 16 -2h11l-10 3h-28z" fill="white" opacity=".8" />
              <path d="M112 28q4 -2 7 2q1 -4 6 -5M127 19q4 -2 6 2q1 -3 5 -4" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d={skyline} />
              <path d={windows} fill="white" opacity=".65" />
              <path d="M0 80Q48 76 153 90T300 74V104H0Z" />
              <path d="M0 92Q65 103 178 90T300 92V104H0Z" className="fill-ink/30" />
            </svg>
            <div className="flex items-center justify-between gap-3 p-5">
              <div>
                <p className="eyebrow">{county} County</p>
                <h3 className="serif mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{pair}</h3>
              </div>
              <span className="shrink-0 text-accent transition-transform group-hover:translate-x-1">
                <Icon name="arrow" size={22} />
              </span>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
