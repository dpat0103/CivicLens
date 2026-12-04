import type { CompareResponse } from "@/lib/api";
import { formatPct, formatValue, METRIC_NOTES } from "@/lib/format";

const METRIC_META: Record<string, { label: string; unit: string | null }> = {
  population: { label: "Population", unit: "count" },
  median_age: { label: "Median age", unit: "years" },
  median_household_income: { label: "Median household income", unit: "$" },
  per_capita_income: { label: "Per capita income", unit: "$" },
  poverty_rate: { label: "Poverty rate", unit: "%" },
  bachelors_or_higher_pct: { label: "Bachelor's or higher", unit: "%" },
  median_rent: { label: "Median rent", unit: "$" },
  median_home_value: { label: "Median home value", unit: "$" },
  rent_burden_pct: { label: "Rent as share of income", unit: "%" },
  homeownership_rate: { label: "Homeownership rate", unit: "%" },
  vacancy_rate: { label: "Vacancy rate", unit: "%" },
  employment: { label: "Employment (countywide)", unit: "count" },
  unemployment_rate: { label: "Unemployment (countywide)", unit: "%" },
  avg_commute_minutes: { label: "Average commute", unit: "min" },
  transit_commute_pct: { label: "Commute by transit", unit: "%" },
  renters_cost_burdened_pct: { label: "Renters spending 30% or more on rent", unit: "%" },
  average_property_tax: { label: "Average residential property tax bill", unit: "$" },
  housing_units_authorized: { label: "Housing units authorized", unit: "count" },
  housing_units_certified: { label: "Housing units certified for occupancy", unit: "count" },
};

const ANNUAL_METRICS = new Set([
  "average_property_tax", "housing_units_authorized", "housing_units_certified",
  "employment", "unemployment_rate",
]);
const REMOVED_METRICS = new Set(["new_housing_permits", "property_crime_rate", "violent_crime_rate"]);

function periodLabel(period: number, key: string) {
  return ANNUAL_METRICS.has(key) ? String(period) : `${period - 4}–${period}`;
}

export default function CompareTable({ data }: { data: CompareResponse }) {
  const { metric_keys, rows } = data;
  const visibleKeys = metric_keys.filter((key) => !REMOVED_METRICS.has(key));

  return (
    <div className="overflow-x-auto border border-rule bg-surface">
      <table className="w-full min-w-[680px] border-collapse text-sm">
        <caption className="sr-only">
          Indicators compared across selected municipalities
        </caption>
        <thead>
          <tr className="border-b border-rule-strong">
            <th
              scope="col"
              className="px-5 py-3 text-left font-medium text-ink-faint"
            >
              Indicator
            </th>
            {rows.map((row) => (
              <th
                key={row.location.fips}
                scope="col"
                className="px-5 py-3 text-left font-medium text-ink"
              >
                {row.location.name}
                <span className="block text-xs font-normal text-ink-faint">
                  {row.location.county}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visibleKeys.map((key) => {
            const meta = METRIC_META[key] ?? { label: key, unit: null };
            return (
              <tr key={key} className="border-b border-rule last:border-0">
                <th
                  scope="row"
                  className="px-5 py-3 text-left font-normal text-ink-muted"
                  title={METRIC_NOTES[key]}
                >
                  {meta.label}
                </th>
                {rows.map((row) => {
                  const detail = row.metric_details?.[key];
                  const baseline = detail?.baseline_value;
                  return (
                    <td key={row.location.fips} className="tabular px-5 py-3 align-top text-ink">
                      {formatValue(detail?.value ?? row.metrics[key], meta.unit)}
                      {detail && (
                        <>
                          <span className="block text-xs text-ink-muted">{periodLabel(detail.period, key)}</span>
                          {baseline != null && detail.baseline_period != null && (
                            <span className="block text-xs text-ink-muted">
                              {meta.unit === "%"
                                ? `${(detail.value - baseline).toFixed(1)} percentage points`
                                : baseline === 0
                                  ? `from ${formatValue(baseline, meta.unit)}`
                                  : formatPct((detail.value / baseline - 1) * 100)}
                              {" since "}{periodLabel(detail.baseline_period, key)}
                            </span>
                          )}
                          {detail.per_thousand_residents != null && (
                            <span className="block text-xs text-ink-muted">{detail.per_thousand_residents} per 1,000 residents</span>
                          )}
                          {detail.provenance === "simulated" && <span className="block text-xs text-ink-muted">Demo data</span>}
                          {detail.source_url && <a href={detail.source_url} className="text-xs text-accent underline">Source</a>}
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
