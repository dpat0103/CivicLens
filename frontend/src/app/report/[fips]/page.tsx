import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import MetricCard from "@/components/MetricCard";
import HousingStory from "@/components/HousingStory";
import AskPanel from "@/components/AskPanel";
import { getAreaReport, ApiError } from "@/lib/api";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  formatPct,
} from "@/lib/format";

export default async function ReportPage({
  params,
}: PageProps<"/report/[fips]">) {
  // Render per request so an "API isn't responding" page is never cached;
  // the data itself comes from the fetch cache in lib/api.ts.
  await connection();
  const { fips } = await params;

  let report;
  try {
    report = await getAreaReport(fips);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    return (
      <main className="mx-auto max-w-6xl px-6 py-16">
        <div className="max-w-xl border-l-2 border-unfavourable bg-surface px-4 py-3">
          <p className="text-ink">
            CivicLens is having trouble loading this town right now. Please try
            again in a minute.
          </p>
        </div>
      </main>
    );
  }

  const { location, categories, headline_changes } = report;
  const highlights = headline_changes
    .filter(
      ({ baseline_period, latest_period }) =>
        baseline_period != null && latest_period != null,
    )
    .slice(0, 4);

  const metrics = Object.values(categories).flat();
  const simulated = metrics.some(
    (s) => s.provenance === "simulated" || s.source?.toLowerCase().includes("seed"),
  );

  return (
    <main>
      <section className="border-b border-rule bg-surface">
        <div className="mx-auto max-w-6xl px-6 pb-10 pt-10">
          <nav className="text-sm text-ink-faint">
            <Link
              href="/places"
              className="transition-colors hover:text-accent"
            >
              Municipalities
            </Link>
            <span className="px-2">/</span>
            <span>{location.county} County</span>
          </nav>

          <div className="mt-4">
            <h1 className="serif text-4xl tracking-tight text-ink">
              {location.name}
            </h1>
            <p className="mt-1 text-ink-muted">
              {location.county} County, New Jersey
            </p>
            {simulated && (
              <p className="mt-3 inline-block bg-flag-soft px-2 py-1 text-xs text-flag">
                Some indicators here are demonstration data, not measured
              </p>
            )}
          </div>
        </div>
      </section>

      <HousingStory fips={location.fips} metrics={metrics} />

      {highlights.length > 0 && (
        <section className="border-b border-rule bg-surface">
          <div className="mx-auto max-w-6xl px-6 py-6">
            <h2 className="serif text-2xl text-ink">What&rsquo;s changing</h2>
            <ul className="mt-4 grid grid-cols-2 gap-5 lg:grid-cols-4">
              {highlights.map((change) => (
                <li key={change.metric_key} className="border-t border-rule pt-3">
                  <span className="block text-sm text-ink-muted">{change.label}</span>
                  <span className="tabular block text-xl font-medium text-ink">
                    {formatPct(change.change_3y_pct)}
                  </span>
                  <span className="tabular text-xs text-ink-muted">
                    {change.baseline_period} to {change.latest_period}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <div className="mx-auto max-w-6xl px-6 py-12">
        {CATEGORY_ORDER.filter((cat) => categories[cat]?.length).map((cat) => (
          <section key={cat} className="mb-12">
            <h2 className="serif border-b border-rule pb-2 text-xl text-ink">
              {CATEGORY_LABELS[cat] ?? cat}
            </h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {categories[cat].map((series) => (
                <MetricCard key={series.metric_key} series={series} />
              ))}
            </div>
          </section>
        ))}

        <section className="mt-4">
          <AskPanel locationName={location.name} />
        </section>

        <p className="mt-10 max-w-[68ch] text-sm leading-relaxed text-ink-faint">
          Figures are survey estimates covering a five-year window and carry
          margins of error that widen for smaller municipalities.{" "}
          <Link
            href="/about"
            className="text-accent underline underline-offset-4"
          >
            How these numbers are put together
          </Link>
        </p>
      </div>
    </main>
  );
}
