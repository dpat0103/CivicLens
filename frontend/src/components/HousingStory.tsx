import Link from "next/link";
import type { MetricSeries } from "@/lib/api";
import { formatPct, formatValue } from "@/lib/format";

const AFFORDABILITY = [
  { key: "median_rent", label: "Median monthly rent" },
  { key: "median_household_income", label: "Median annual household income" },
  { key: "renters_cost_burdened_pct", label: "Renters spending at least 30% of income on rent" },
];
const DEVELOPMENT = ["average_property_tax", "housing_units_authorized", "housing_units_certified"];

function housingTrend(rent?: MetricSeries, income?: MetricSeries) {
  if (!rent || !income || rent.provenance !== "measured" || income.provenance !== "measured") return null;
  const rentHistory = new Map(rent.history.map((point) => [point.period, point.value]));
  const incomeHistory = new Map(income.history.map((point) => [point.period, point.value]));
  const years = [...rentHistory.keys()].filter((year) => incomeHistory.has(year)).sort((a, b) => b - a);
  const current = years[0];
  const baseline = years.find((year) => year <= current - 5);
  if (baseline === undefined) return null;
  const rentBefore = rentHistory.get(baseline)!;
  const incomeBefore = incomeHistory.get(baseline)!;
  if (rentBefore <= 0 || incomeBefore <= 0) return null;
  return {
    current,
    baseline,
    rent: (rentHistory.get(current)! / rentBefore - 1) * 100,
    income: (incomeHistory.get(current)! / incomeBefore - 1) * 100,
  };
}

export default function HousingStory({ fips, metrics }: { fips: string; metrics: MetricSeries[] }) {
  const byKey = new Map(metrics.map((metric) => [metric.metric_key, metric]));
  const trend = housingTrend(byKey.get("median_rent"), byKey.get("median_household_income"));
  const population = byKey.get("population");
  const development = DEVELOPMENT.flatMap((key) => byKey.get(key) ?? []);

  return (
    <section className="border-b border-rule bg-surface">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="serif text-2xl text-ink">How affordable is it to live here?</h2>
          <Link className="text-sm font-medium text-accent underline underline-offset-4" href={`/compare?fips=${fips}`}>
            Compare with another town
          </Link>
        </div>
        {trend && (
          <p className="mt-3 max-w-3xl text-ink-muted">
            Between {trend.baseline - 4}–{trend.baseline} and {trend.current - 4}–{trend.current},
            median rent changed {formatPct(trend.rent)} and median household income changed {formatPct(trend.income)}.
            These figures are in dollars reported for each period.
          </p>
        )}
        <dl className="mt-4 grid gap-4 sm:grid-cols-3">
          {AFFORDABILITY.map(({ key, label }) => {
            const metric = byKey.get(key);
            return (
              <div key={key} className="border-t border-rule pt-3">
                <dt className="text-sm text-ink-muted">{label}</dt>
                <dd className="tabular mt-1 text-xl font-medium text-ink">
                  {metric ? formatValue(metric.latest_value, metric.unit) : "Unavailable"}
                </dd>
                {metric && (
                  <dd className="text-xs text-ink-muted">
                    {metric.latest_period - 4}–{metric.latest_period} estimate
                    {metric.provenance === "simulated" && " · Demo data"}
                    {metric.source_url && <> · <a className="underline" href={metric.source_url}>Source</a></>}
                  </dd>
                )}
              </div>
            );
          })}
        </dl>
        {development.length > 0 && (
          <>
            <h3 className="serif mt-7 text-xl text-ink">Property taxes and new housing</h3>
            <dl className="mt-4 grid gap-4 sm:grid-cols-3">
              {development.map((metric) => {
                const residents = population?.history.find((point) => point.period === metric.latest_period)?.value;
                return (
                  <div key={metric.metric_key} className="border-t border-rule pt-3">
                    <dt className="text-sm text-ink-muted">{metric.label}</dt>
                    <dd className="tabular mt-1 text-xl font-medium text-ink">{formatValue(metric.latest_value, metric.unit)}</dd>
                    <dd className="text-xs text-ink-muted">
                      {metric.latest_period}
                      {metric.unit === "count" && residents && residents > 0
                        ? ` · ${(metric.latest_value / residents * 1000).toFixed(1)} per 1,000 residents` : ""}
                      {metric.source_url && <> · <a className="underline" href={metric.source_url}>Source</a></>}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </>
        )}
        <p className="mt-5 max-w-3xl text-xs text-ink-muted">
          Census figures cover five-year periods. Small differences can reflect survey uncertainty.
          Household income includes renters and homeowners. The rent-burden share uses renter households with a reported rent-to-income ratio.
        </p>
      </div>
    </section>
  );
}
