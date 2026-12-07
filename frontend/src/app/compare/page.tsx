import CompareView from "@/components/CompareView";

export const metadata = {
  title: "Compare towns | CivicLens",
  description:
    "Put two to six New Jersey municipalities side by side on rent, income, property taxes, new housing and commuting, using matched reporting periods.",
};

export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const { fips } = await searchParams;
  const requested = Array.isArray(fips) ? fips : fips ? [fips] : [];
  // Deduplicated and capped here so the client and the API agree on what
  // a link can restore.
  const initialFips = [...new Set(requested.filter((code) => /^\d{10}$/.test(code)))].slice(0, 6);
  return <CompareView initialFips={initialFips} />;
}
