import type { Metadata } from "next";
import { cache } from "react";
import CompareView from "@/components/CompareView";
import { compareLocations, getLocationsByFips, type CompareResponse, type Location } from "@/lib/api";
import { SERVER_FETCH_TIMEOUT_MS } from "@/lib/site";

const DESCRIPTION =
  "Put two to six New Jersey municipalities side by side on rent, income, property taxes, new housing and commuting, using matched reporting periods.";

/** Deduplicated and capped here so the server, the client and the API agree on what a link can restore. */
function requestedFips(fips: string | string[] | undefined) {
  const requested = Array.isArray(fips) ? fips : fips ? [fips] : [];
  return [...new Set(requested.filter((code) => /^\d{10}$/.test(code)))].slice(0, 6);
}

/**
 * The towns and comparison for a shared link, or null when the API doesn't
 * answer in time. The browser then restores the link itself and shows that
 * the API is waking up. Shared by the page and its metadata.
 */
const loadComparison = cache(
  async (key: string): Promise<{ locations: Location[]; data: CompareResponse | null } | null> => {
    const fips = key.split(",");
    const options = { timeoutMs: SERVER_FETCH_TIMEOUT_MS };
    try {
      const [found, data] = await Promise.all([
        getLocationsByFips(fips, options),
        fips.length >= 2 ? compareLocations(fips, options) : Promise.resolve(null),
      ]);
      const byFips = new Map(found.map((l) => [l.fips, l]));
      const locations = fips.map((f) => byFips.get(f)).filter((l): l is Location => Boolean(l));
      // A partial match is left to the client, which explains what is missing.
      return locations.length === fips.length ? { locations, data } : null;
    } catch {
      return null;
    }
  },
);

function listNames(names: string[]) {
  return names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export async function generateMetadata({ searchParams }: PageProps<"/compare">): Promise<Metadata> {
  const fips = requestedFips((await searchParams).fips);
  const loaded = fips.length >= 2 ? await loadComparison(fips.join(",")) : null;
  if (!loaded) return { title: "Compare towns", description: DESCRIPTION };
  const names = loaded.locations.map((l) => l.name);
  return {
    title: names.join(" vs "),
    description: `${listNames(names)}, New Jersey, compared on rent, household income, property taxes, new housing and commuting, using reporting periods every town shares.`,
  };
}

export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const fips = requestedFips((await searchParams).fips);
  const loaded = fips.length ? await loadComparison(fips.join(",")) : null;
  return <CompareView initialFips={fips} initialSelected={loaded?.locations} initialData={loaded?.data ?? null} />;
}
