"use client";

import { useEffect, useState } from "react";
import LocationSearch from "@/components/LocationSearch";
import CompareTable from "@/components/CompareTable";
import {
  compareLocations,
  getLocationsByFips,
  type Location,
  type CompareResponse,
  ApiError,
} from "@/lib/api";

// After this long, a pending request is most likely waiting for the free
// API instance to wake, which takes 20-60 seconds. Say so rather than look
// broken.
const SLOW_MS = 4000;

/**
 * `initialFips` comes from the server-rendered page's ?fips=… params, so the
 * first render already knows a shared link is being restored and never
 * flashes the empty "add your first municipality" state while it loads.
 */
export default function CompareView({ initialFips }: { initialFips: string[] }) {
  const [selected, setSelected] = useState<Location[]>([]);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(initialFips.length > 0);
  // Which pending operation has been running longer than SLOW_MS.
  const [slowFor, setSlowFor] = useState<string | null>(null);
  // The outcome of the last comparison, tagged with the selection it was
  // for. Loading and staleness are derived from the tag rather than set
  // inside the effect, which would cascade renders.
  const [outcome, setOutcome] = useState<{
    key: string;
    data: CompareResponse | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  // Pre-fill from ?fips=…&fips=… so links such as the home page example
  // open with the comparison already showing. Only the linked towns are
  // fetched, not the full list of 564.
  const initialKey = initialFips.join(",");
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
    if (!ready) return;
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
  }, [ready, selectionKey]);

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
    <main className="mx-auto max-w-6xl px-6 py-12">
      <h1 className="serif text-3xl tracking-tight text-ink">Compare</h1>
      <p className="mt-2 max-w-[68ch] text-ink-muted">
        Put two to six municipalities side by side. Countywide indicators will
        repeat for municipalities that share a county.
      </p>

      <div className="mt-8 max-w-lg">
        <LocationSearch
          mode="select"
          onSelect={addLocation}
          exclude={selected.map((s) => s.fips)}
          placeholder={full ? "Six is the maximum" : "Add a municipality"}
        />
      </div>

      {selected.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {selected.map((loc) => (
            <li
              key={loc.fips}
              className="flex items-center gap-2 border border-rule-strong bg-surface px-3 py-1.5 text-sm"
            >
              <span className="text-ink">{loc.name}</span>
              <span className="text-xs text-ink-faint">{loc.county}</span>
              <button
                onClick={() => removeLocation(loc.fips)}
                aria-label={`Remove ${loc.name}`}
                className="text-ink-faint transition-colors hover:text-unfavourable"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {restoring && selected.length === 0 && (
        <p className="mt-6 text-sm text-ink-muted" role="status">
          Loading the towns in this link…
        </p>
      )}

      {!restoring && selected.length === 0 && (
        <p className="mt-6 text-sm text-ink-muted">
          Search above to add your first municipality.
        </p>
      )}

      {selected.length === 1 && (
        <p className="mt-6 text-sm text-ink-muted">
          Add one more to see the comparison.
        </p>
      )}

      {full && (
        <p className="mt-3 text-sm text-ink-faint">
          Remove one to swap in a different municipality.
        </p>
      )}

      {(error || restoreError) && (
        <div className="mt-6 max-w-xl border-l-2 border-unfavourable bg-surface px-4 py-3">
          <p className="text-sm text-ink">{error || restoreError}</p>
        </div>
      )}

      {loading && (
        <p className="mt-6 text-sm text-ink-muted" role="status">Loading comparison…</p>
      )}

      {slow && (
        <p className="mt-2 max-w-xl text-sm text-ink-faint">
          The CivicLens data server sleeps when it hasn’t been used for a while.
          It is waking up now, which can take up to a minute.
        </p>
      )}

      {data && !loading && (
        <div className="mt-8">
          <CompareTable data={data} />
          <p className="mt-3 max-w-[68ch] text-xs leading-relaxed text-ink-faint">
            When towns share a reporting period, the table uses that period.
            A change appears when every selected town has a matching baseline.
            Census changes use non-overlapping five-year estimates.
          </p>
        </div>
      )}
    </main>
  );
}
