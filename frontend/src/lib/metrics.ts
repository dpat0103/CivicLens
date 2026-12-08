import type { Capped, MetricContext, MetricSeries } from "@/lib/api";
import { formatPct, formatValue } from "@/lib/format";

/** Which way is better for residents, where that is not a matter of opinion. */
type Direction = "up" | "down" | "neutral";

interface MetricMeta {
  label: string;
  category: string;
  unit: string;
  /** Calendar-year figure (BLS, NJ DCA) rather than a five-year ACS estimate. */
  annual?: boolean;
  direction: Direction;
  note: string;
}

export const METRICS: Record<string, MetricMeta> = {
  population: { label: "Population", category: "population", unit: "count", direction: "neutral", note: "Total residents." },
  median_age: { label: "Median age", category: "population", unit: "years", direction: "neutral", note: "Half of residents are older, half younger." },
  median_household_income: { label: "Median household income", category: "population",
    unit: "$",
    direction: "up",
    note: "Half of households earn more, half less. Renters and owners.",
  },
  per_capita_income: { label: "Per capita income", category: "population", unit: "$", direction: "up", note: "Total income divided by every resident, children included." },
  poverty_rate: { label: "Poverty rate", category: "population", unit: "%", direction: "down", note: "Residents below the federal poverty threshold." },
  bachelors_or_higher_pct: { label: "Bachelor's degree or higher", category: "population", unit: "%", direction: "up", note: "Adults 25 and over." },
  median_rent: { label: "Median rent", category: "housing", unit: "$", direction: "neutral", note: "Monthly gross rent, including utilities the tenant pays." },
  median_home_value: { label: "Median home value", category: "housing", unit: "$", direction: "neutral", note: "Owner-occupied homes, as estimated by their owners." },
  rent_burden_pct: { label: "Median rent as share of income", category: "housing", unit: "%", direction: "down", note: "For the typical renter household." },
  renters_cost_burdened_pct: { label: "Renters paying 30% or more on rent", category: "housing",
    unit: "%",
    direction: "down",
    note: "Share of renter households above the usual affordability line.",
  },
  homeownership_rate: { label: "Homeownership rate", category: "housing", unit: "%", direction: "neutral", note: "Occupied homes lived in by their owner." },
  vacancy_rate: { label: "Vacancy rate", category: "housing", unit: "%", direction: "neutral", note: "Housing units with no one living in them, including seasonal homes." },
  average_property_tax: { label: "Average residential tax bill", category: "housing",
    unit: "$",
    annual: true,
    direction: "neutral",
    note: "Before credits and deductions.",
  },
  housing_units_authorized: { label: "Housing units authorized", category: "housing",
    unit: "count",
    annual: true,
    direction: "neutral",
    note: "Units covered by building permits issued that year.",
  },
  housing_units_certified: { label: "Housing units completed", category: "housing",
    unit: "count",
    annual: true,
    direction: "neutral",
    note: "Units certified for occupancy that year.",
  },
  employment: { label: "Employment", category: "employment", unit: "count", annual: true, direction: "neutral", note: "County residents with a job. Reported for the county." },
  unemployment_rate: { label: "Unemployment rate", category: "employment",
    unit: "%",
    annual: true,
    direction: "down",
    note: "Share of the county labour force looking for work.",
  },
  avg_commute_minutes: { label: "Average commute", category: "transportation", unit: "min", direction: "down", note: "One way, for residents who travel to work." },
  transit_commute_pct: { label: "Commute by transit", category: "transportation", unit: "%", direction: "neutral", note: "Workers who take public transport to work." },
};

export const CATEGORY_ORDER = ["housing", "population", "employment", "transportation"];

export const CATEGORY_LABELS: Record<string, string> = {
  housing: "Housing",
  population: "People and income",
  employment: "Work",
  transportation: "Getting around",
};

/**
 * ACS publishes a median beyond its table range as a code one step past the
 * limit: $3,501 means "$3,500 or more", $99 means "less than $100". Mirrors
 * backend/app/census_caps.py, which also flags these values in the API.
 */
const CENSUS_CODES: Record<string, [number | null, number | null]> = {
  median_rent: [99, 3501],
  median_home_value: [9999, 2000001],
  median_household_income: [2499, 250001],
  rent_burden_pct: [9, 51],
};

export function cappedSide(key: string, value: number | null | undefined): Capped {
  const [low, high] = CENSUS_CODES[key] ?? [null, null];
  if (value == null) return null;
  if (value === high) return "above";
  if (value === low) return "below";
  return null;
}

export const CAP_NOTE = "The Census publishes only that the figure is beyond this limit.";

/** A figure in its indicator's unit, with Census caps shown as "$3,500+" or "under $100". */
export function formatMetric(
  key: string,
  value: number | null | undefined,
  unit: string | null = METRICS[key]?.unit ?? null,
) {
  const side = cappedSide(key, value);
  if (value == null || !side) return formatValue(value, unit);
  return side === "above" ? `${formatValue(value - 1, unit)}+` : `under ${formatValue(value + 1, unit)}`;
}

/** "1st", or "Tied for 1st" when other towns share the value. */
export function rankLabel(rank: number, ties = 1) {
  return ties > 1 ? `Tied for ${ordinal(rank)}` : ordinal(rank);
}

export function metricLabel(key: string, fallback?: string) {
  return METRICS[key]?.label ?? fallback?.replace(" (Countywide)", "") ?? key;
}

export function isAnnual(key: string) {
  return Boolean(METRICS[key]?.annual);
}

/** "2023" for calendar-year figures, "2019–2023" for five-year estimates. */
export function periodLabel(key: string, period: number) {
  return isAnnual(key) ? String(period) : `${period - 4}–${period}`;
}

export function ordinal(n: number) {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n.toLocaleString()}${suffix}`;
}

export type Tone = "favourable" | "unfavourable" | "neutral";

export interface Change {
  text: string;
  since: string;
  tone: Tone;
}

/**
 * Change from the most recent comparable baseline. Five-year estimates are
 * compared only with a window that does not overlap (five years earlier);
 * annual figures with the year before. Rates change in percentage points.
 */
export function changeFor(series: MetricSeries): Change | null {
  const annual = isAnnual(series.metric_key);
  const baselinePeriod = annual ? series.baseline_1y_period : series.baseline_5y_period;
  const pct = annual ? series.change_1y_pct : series.change_5y_pct;
  if (baselinePeriod == null || baselinePeriod > series.latest_period - (annual ? 1 : 5)) return null;
  const baseline = series.history.find((point) => point.period === baselinePeriod);
  if (!baseline) return null;
  // The true value behind a Census cap is unknown, so is any change to or from it.
  if (cappedSide(series.metric_key, baseline.value) || cappedSide(series.metric_key, series.latest_value)) return null;

  const unit = METRICS[series.metric_key]?.unit ?? series.unit;
  let delta: number;
  let text: string;
  if (unit === "%") {
    delta = series.latest_value - baseline.value;
    text = `${delta > 0 ? "+" : ""}${delta.toFixed(1)} pts`;
  } else if (pct == null) {
    return null;
  } else {
    delta = pct;
    text = formatPct(pct);
  }

  const direction = METRICS[series.metric_key]?.direction ?? "neutral";
  let tone: Tone = "neutral";
  if (direction !== "neutral" && Math.abs(delta) >= 0.05) {
    tone = (delta > 0) === (direction === "up") ? "favourable" : "unfavourable";
  }
  return { text, since: `since ${periodLabel(series.metric_key, baselinePeriod)}`, tone };
}

export const TONE_CLASS: Record<Tone, string> = {
  favourable: "text-favourable",
  unfavourable: "text-unfavourable",
  neutral: "text-ink-muted",
};

/** The value a ranking compares, which is a per-resident rate for construction counts. */
export function formatCompared(context: MetricContext, key: string, unit: string | null, value = context.value) {
  return context.measure === "per_1000" ? `${value.toFixed(1)} per 1,000 residents` : formatMetric(key, value, unit);
}

/** "4th highest of 564 towns" or "2nd highest of 21 counties". */
export function rankPhrase(context: MetricContext) {
  const peers = context.scope === "county" ? "counties" : "NJ towns";
  return `${rankLabel(context.rank, context.ties)} highest of ${context.count.toLocaleString()} ${peers}`;
}
