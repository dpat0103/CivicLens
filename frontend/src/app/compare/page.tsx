import type { Metadata } from "next";
import CompareView from "@/components/CompareView";
import { comparePublishedTowns } from "@/lib/published-comparison";
import { findTowns } from "@/lib/town-catalog";

const DESCRIPTION =
  "Put two to six New Jersey municipalities side by side on rent, income, property taxes, new housing and commuting, using matched reporting periods.";

function requestedFips(fips: string | string[] | undefined) {
  const requested = Array.isArray(fips) ? fips : fips ? [fips] : [];
  return [...new Set(requested.filter((code) => /^\d{10}$/.test(code)))].slice(0, 6);
}

function listNames(names: string[]) {
  return names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export async function generateMetadata({ searchParams }: PageProps<"/compare">): Promise<Metadata> {
  const fips = requestedFips((await searchParams).fips);
  const locations = findTowns(fips);
  if (locations.length < 2 || locations.length !== fips.length) {
    return { title: "Compare towns", description: DESCRIPTION };
  }

  const names = locations.map((town) => town.name);
  return {
    title: names.join(" vs "),
    description: `${listNames(names)}, New Jersey, compared on rent, household income, property taxes, new housing and commuting, using reporting periods every town shares.`,
  };
}

export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const fips = requestedFips((await searchParams).fips);
  const locations = findTowns(fips);
  const data = locations.length >= 2 ? await comparePublishedTowns(locations) : null;
  return (
    <CompareView
      key={fips.join(",")}
      initialSelected={locations}
      initialData={data}
      initialError={locations.length !== fips.length ? "Some towns in this link could not be found." : null}
    />
  );
}
