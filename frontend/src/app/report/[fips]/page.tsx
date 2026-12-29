import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import AskPanel from "@/components/AskPanel";
import IndicatorRow from "@/components/IndicatorRow";
import RentIncomeChart from "@/components/RentIncomeChart";
import SectionTabs from "@/components/SectionTabs";
import TownLocator from "@/components/TownLocator";
import { Callout, Container, SectionHeading, buttonClass } from "@/components/ui";
import { getAreaReport, ApiError, type AreaReport, type MetricSeries } from "@/lib/api";
import { formatPct } from "@/lib/format";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  METRICS,
  cappedSide,
  formatMetric,
  metricLabel,
  periodLabel,
  rankLabel,
} from "@/lib/metrics";

const KEY_FACTS = ["population", "median_household_income", "median_rent", "average_property_tax"];

export async function generateMetadata({ params }: PageProps<"/report/[fips]">): Promise<Metadata> {
  const { fips } = await params;
  try {
    const { location } = await getAreaReport(fips);
    return {
      title: `${location.name}, ${location.county} County`,
      description: `Rent, income, property taxes and new housing in ${location.name}, New Jersey, ranked against every town in the state.`,
    };
  } catch {
    return { title: "Town report" };
  }
}

/**
 * Rent and income change between the latest five-year window and the last one
 * that doesn't overlap it. "capped" when either end of either series is a
 * Census cap, since the true change is then unknown.
 */
function affordabilityChange(rent?: MetricSeries, income?: MetricSeries) {
  if (!rent || !income || rent.provenance !== "measured" || income.provenance !== "measured") return null;
  const incomeBy = new Map(income.history.map((p) => [p.period, p.value]));
  const rentBy = new Map(rent.history.map((p) => [p.period, p.value]));
  const years = [...rentBy.keys()].filter((y) => incomeBy.has(y)).sort((a, b) => b - a);
  const current = years[0];
  const baseline = years.find((y) => y <= current - 5);
  if (current === undefined || baseline === undefined) return null;
  const [r0, i0] = [rentBy.get(baseline)!, incomeBy.get(baseline)!];
  if (r0 <= 0 || i0 <= 0) return null;
  const ends = [
    ["median_rent", r0],
    ["median_rent", rentBy.get(current)!],
    ["median_household_income", i0],
    ["median_household_income", incomeBy.get(current)!],
  ] as const;
  if (ends.some(([key, value]) => cappedSide(key, value))) return "capped" as const;
  return {
    current,
    baseline,
    rent: (rentBy.get(current)! / r0 - 1) * 100,
    income: (incomeBy.get(current)! / i0 - 1) * 100,
  };
}

export default async function ReportPage({ params }: PageProps<"/report/[fips]">) {
  // Per-request rendering keeps an error page out of the cache; the data
  // itself is cached in lib/api.ts.
  await connection();
  const { fips } = await params;

  let report: AreaReport;
  try {
    report = await getAreaReport(fips);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    return (
      <main>
        <Container className="py-20">
          <Callout tone="error">
            This town report didn&rsquo;t load. The data server may be waking up; reload in a minute.
          </Callout>
        </Container>
      </main>
    );
  }

  const { location, categories, context = {} } = report;
  const metrics = Object.values(categories).flat();
  const byKey = new Map(metrics.map((m) => [m.metric_key, m]));
  const simulated = metrics.some((s) => s.provenance === "simulated");
  const rent = byKey.get("median_rent");
  const income = byKey.get("median_household_income");
  const burdened = byKey.get("renters_cost_burdened_pct");
  const trend = affordabilityChange(rent, income);
  const grouped = new Map<string, MetricSeries[]>();
  for (const series of [...metrics].sort(
    (a, b) => Object.keys(METRICS).indexOf(a.metric_key) - Object.keys(METRICS).indexOf(b.metric_key),
  )) {
    const cat = METRICS[series.metric_key]?.category ?? series.category;
    grouped.set(cat, [...(grouped.get(cat) ?? []), series]);
  }
  const sections = CATEGORY_ORDER.filter((cat) => grouped.get(cat)?.length);
  const sources = [
    ...new Map(metrics.filter((m) => m.source_url).map((m) => [m.source_url!, m.source ?? m.source_url!])).entries(),
  ];

  const tabs = [
    { id: "summary", label: "Summary" },
    ...sections.map((cat) => ({ id: cat, label: CATEGORY_LABELS[cat] ?? cat })),
    { id: "ask", label: "Ask" },
    { id: "sources", label: "Sources" },
  ];

  return (
    <main>
      <header className="border-b border-rule bg-[#e6f1e9]">
        <Container className="pb-8 pt-8">
          <nav aria-label="Breadcrumb" className="text-sm text-ink-faint">
            <Link href="/places" className="hover:text-accent">
              Towns
            </Link>
            <span className="px-2" aria-hidden="true">
              /
            </span>
            <span>{location.county} County</span>
          </nav>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-6">
            <div>
              <h1 className="serif text-[2.5rem] font-semibold leading-[1.05] tracking-tight text-ink sm:text-[3.65rem]">
                {location.name}
              </h1>
              <p className="mt-2 text-ink-muted">{location.county} County, New Jersey</p>
            </div>
            <TownLocator fips={location.fips} name={location.name} />
            <div className="flex flex-wrap gap-2">
              <Link href={`/compare?fips=${location.fips}`} className={buttonClass.primary}>
                <Icon name="compare" /> Compare with another town
              </Link>
              <Link href="/rankings" className={buttonClass.secondary}>
                <Icon name="chart" /> Statewide rankings
              </Link>
            </div>
          </div>
          {simulated && (
            <p className="mt-4 inline-block bg-flag-soft px-2 py-1 text-xs text-flag">
              Some indicators on this page are demonstration data, not measured.
            </p>
          )}

          <dl className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {KEY_FACTS.map((key, i) => {
              const series = byKey.get(key);
              const ctx = context[key];
              return (
                <div
                  key={key}
                  className="flex flex-col gap-2 rounded-2xl border border-rule bg-surface p-4 sm:p-5"
                >
                  <dt className="flex flex-1 flex-col gap-2 text-sm font-medium text-ink-muted">
                    <Icon name={i === 0 ? "people" : i === 1 ? "chart" : i === 2 ? "home" : "archive"}
                      className={["text-series-1", "text-series-3", "text-series-2", "text-series-5"][i]} size={23} />
                    {metricLabel(key, series?.label)}
                  </dt>
                  <dd>
                    <span className="block text-xl sm:text-[1.85rem] font-semibold leading-none tracking-tight text-ink">
                      {series ? formatMetric(key, series.latest_value, METRICS[key]?.unit ?? series.unit) : "Not reported"}
                    </span>
                    {series && (
                      <span className="tabular mt-1.5 block text-xs text-ink-faint">
                        {periodLabel(key, series.latest_period)}
                        {ctx && ctx.period === series.latest_period && ` · ${rankLabel(ctx.rank, ctx.ties)} of ${ctx.count.toLocaleString()}`}
                      </span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </Container>
      </header>

      <SectionTabs sections={tabs} />

      <Container className="py-12">
        <section aria-labelledby="summary" className="mb-16">
          <SectionHeading id="summary" eyebrow="Summary" title="Can people afford to rent here?" />
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div>
              {trend === "capped" ? (
                <p className="max-w-2xl text-ink-muted">
                  The Census publishes {location.name}&rsquo;s median rent or income only as beyond its reporting limit
                  in one of the periods, so the change can&rsquo;t be measured.
                </p>
              ) : trend ? (
                <p className="max-w-2xl text-lg leading-relaxed text-ink">
                  From {trend.baseline - 4}–{trend.baseline} to {trend.current - 4}–{trend.current}, median rent in{" "}
                  {location.name} changed <strong className="font-semibold">{formatPct(trend.rent)}</strong> and median
                  household income changed <strong className="font-semibold">{formatPct(trend.income)}</strong>
                  {Math.abs(trend.rent - trend.income) >= 1 &&
                    (trend.rent > trend.income ? ", so rent grew faster than income." : ", so income grew faster than rent.")}
                  {Math.abs(trend.rent - trend.income) < 1 && ", roughly in step."}
                </p>
              ) : (
                <p className="max-w-2xl text-ink-muted">
                  There are not yet two non-overlapping Census periods to compare rent and income for {location.name}.
                </p>
              )}
              {rent && income && (
                <div className="mt-6 rounded-2xl border border-rule bg-surface p-5 empty:hidden">
                  <RentIncomeChart rent={rent.history} income={income.history} />
                </div>
              )}
            </div>
            <dl className="self-start divide-y divide-[#dcd6c8] rounded-2xl bg-[#faf0d9] px-6 [&>div]:py-5">
              {[rent, income, burdened].map((series, i) => {
                const key = ["median_rent", "median_household_income", "renters_cost_burdened_pct"][i];
                const ctx = context[key];
                return (
                  <div key={key}>
                    <dt className="text-sm text-ink-muted">{metricLabel(key)}</dt>
                    <dd className="my-1 text-2xl font-semibold text-ink">
                      {series ? formatMetric(key, series.latest_value) : "Not reported"}
                    </dd>
                    {series && (
                      <dd className="tabular text-xs text-ink-faint">
                        {periodLabel(key, series.latest_period)}
                        {ctx?.state.median != null &&
                          ` · NJ median ${formatMetric(key, ctx.state.median)}${
                            ctx.period !== series.latest_period ? ` in ${periodLabel(key, ctx.period)}` : ""
                          }`}
                      </dd>
                    )}
                  </div>
                );
              })}
            </dl>
          </div>
        </section>

        {sections.map((cat) => (
          <section key={cat} aria-labelledby={cat} className="mb-16">
            <SectionHeading id={cat} title={CATEGORY_LABELS[cat] ?? cat} />
            <ul className="space-y-4">
              {grouped.get(cat)!.map((series) => (
                <IndicatorRow
                  key={series.metric_key}
                  series={series}
                  context={context[series.metric_key]}
                  townName={location.name}
                />
              ))}
            </ul>
          </section>
        ))}

        <section aria-labelledby="ask" className="mb-16">
          <SectionHeading id="ask" title="Ask a question" />
          <AskPanel locationName={location.name} />
        </section>

        <section aria-labelledby="sources">
          <SectionHeading id="sources" title="Sources" />
          <ul className="grid gap-x-10 gap-y-2 text-sm sm:grid-cols-2">
            {sources.map(([href, name]) => (
              <li key={href}>
                <a href={href} className="text-accent hover:underline hover:underline-offset-4">
                  {name}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-6 max-w-[68ch] text-sm text-ink-muted">
            Census figures are five-year estimates, and changes compare windows that do not overlap. Tax and construction
            figures are calendar years. Employment is reported for the county.{" "}
            <Link href="/about" className="text-accent underline underline-offset-4">
              Methodology
            </Link>
          </p>
        </section>
      </Container>
    </main>
  );
}
