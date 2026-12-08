"use client";

import { useEffect, useState } from "react";
import LocationSearch from "@/components/LocationSearch";
import CompareTable from "@/components/CompareTable";
import { Callout, Container, PageHeader } from "@/components/ui";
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
      <PageHeader
        eyebrow="Compare"
        title="Compare towns"
        dek="Up to six towns side by side, each figure from a reporting period they all share."
      />
      <Container className="py-10">
      <div className="max-w-lg">
        <LocationSearch
          mode="select"
          onSelect={addLocation}
          exclude={selected.map((s) => s.fips)}
          placeholder={full ? "Six towns is the maximum" : selected.length ? "Add another town" : "Add a town"}
        />
      </div>

      {selected.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {selected.map((loc) => (
            <li
              key={loc.fips}
              className="flex items-center gap-2 rounded-full border border-rule-strong bg-surface py-1 pl-3.5 pr-1.5 text-sm"
            >
              <span className="text-ink">{loc.name}</span>
              <span className="text-xs text-ink-faint">{loc.county}</span>
              <button
                onClick={() => removeLocation(loc.fips)}
                aria-label={`Remove ${loc.name}`}
                className="flex h-6 w-6 items-center justify-center rounded-full text-ink-faint transition-colors hover:bg-paper hover:text-ink"
              >
                <span aria-hidden="true">×</span>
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
          Add a town to start, or try Montclair and Bloomfield from the home page.
        </p>
      )}

      {selected.length === 1 && (
        <p className="mt-6 text-sm text-ink-muted">
          Add one more to see the comparison.
        </p>
      )}

      {full && (
        <p className="mt-3 text-sm text-ink-faint">
          Remove one to add another.
        </p>
      )}

      {(error || restoreError) && (
        <Callout tone="error" className="mt-6">
          {error || restoreError}
        </Callout>
      )}

      {loading && (
        <p className="mt-6 text-sm text-ink-muted" role="status">Loading comparison…</p>
      )}

      {slow && (
        <p className="mt-2 max-w-xl text-sm text-ink-faint">
          The data server sleeps when idle and is waking up. This can take up to a minute.
        </p>
      )}

      {data && !loading && (
        <div className="mt-8">
          <CompareTable data={data} />
          <p className="mt-3 max-w-[68ch] text-xs leading-relaxed text-ink-faint">
            Changes appear only when every town has the same baseline period. Census changes compare
            five-year windows that do not overlap.
          </p>
        </div>
      )}
      </Container>
    </main>
  );
}
