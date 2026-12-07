export function formatValue(
  value: number | null | undefined,
  unit: string | null | undefined,
): string {
  if (value === null || value === undefined) return "\u2014";
  switch (unit) {
    case "$":
      return `$${Math.round(value).toLocaleString()}`;
    case "%":
      return `${value.toFixed(1)}%`;
    case "min":
      return `${Math.round(value)} min`;
    case "years":
      return `${value.toFixed(1)} yrs`;
    case "count":
      return Math.round(value).toLocaleString();
    case "per 1,000":
      return `${value.toFixed(1)} / 1,000`;
    case "index":
      return value.toFixed(1);
    default:
      return value.toLocaleString();
  }
}

export function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined) return "\u2014";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

export const CATEGORY_LABELS: Record<string, string> = {
  population: "People and income",
  housing: "Housing",
  employment: "Work",
  transportation: "Getting around",
  safety: "Safety",
};

export const CATEGORY_ORDER = [
  "population",
  "housing",
  "employment",
  "transportation",
  "safety",
];

// Metrics where a decrease is the desirable direction.
export const INVERTED_METRICS = new Set([
  "property_crime_rate",
  "violent_crime_rate",
  "unemployment_rate",
  "avg_commute_minutes",
  "poverty_rate",
  "rent_burden_pct",
  "vacancy_rate",
]);

export const METRIC_NOTES: Record<string, string> = {
  median_rent:
    "Median monthly gross rent, including utilities paid by the tenant.",
  median_home_value:
    "Median value of owner-occupied homes, as estimated by their owners.",
  rent_burden_pct:
    "Median share of household income going to rent. Above 30% is generally considered burdened.",
  homeownership_rate:
    "Share of occupied homes lived in by their owner rather than rented.",
  vacancy_rate: "Share of all housing units that are unoccupied.",
  median_household_income:
    "Midpoint of household income. Half of households earn more, half less.",
  per_capita_income:
    "Total income divided by every resident, including children.",
  poverty_rate:
    "Share of residents with income below the federal poverty threshold.",
  bachelors_or_higher_pct:
    "Share of adults 25 and over holding at least a bachelor's degree.",
  median_age: "Midpoint of resident ages.",
  population: "Total residents.",
  employment:
    "People employed across the whole county, not this municipality alone.",
  unemployment_rate:
    "Countywide share of the labour force actively seeking work.",
  avg_commute_minutes:
    "Mean one-way travel time to work for residents who commute.",
  transit_commute_pct:
    "Share of commuters travelling to work by public transport.",
};

export const INTENT_LABELS: Record<string, string> = {
  lookup: "Database query",
  compare: "Database query",
  explanatory: "From source records",
  methodology: "From methodology notes",
  unsupported: "Outside the dataset",
};

export const INTENT_EXPLANATIONS: Record<string, string> = {
  lookup:
    "This figure comes from the database for the reporting period shown.",
  compare:
    "These figures come from the database for a shared reporting period.",
  explanatory:
    "This answer quotes the indexed records listed below.",
  methodology:
    "This answer quotes the methodology notes listed below.",
  unsupported: "Nothing in the dataset answers this.",
};

/** The note under an answer, including the two cases INTENT_EXPLANATIONS can't express. */
export function answerExplanation(result: {
  intent: string;
  retrieval: { used: boolean };
  numeric_check?: string;
}): string {
  let text = INTENT_EXPLANATIONS[result.intent] ?? "";
  if (result.intent === "compare" && result.retrieval.used) {
    text =
      "The figures come from the database. The explanation quotes the indexed records listed below.";
  }
  if (result.numeric_check === "failed_fallback") {
    text +=
      " The generated explanation mentioned a number that is not in those records, so sentences quoted directly from them are shown instead.";
  }
  return text;
}

export function intentTone(intent: string): string {
  switch (intent) {
    case "lookup":
    case "compare":
      return "border-favourable/40 bg-favourable/10 text-favourable";
    case "explanatory":
    case "methodology":
      return "border-accent/30 bg-accent-soft text-accent";
    default:
      return "border-rule bg-paper text-ink-faint";
  }
}

// Provenance is an array on database answers and a string on retrieved chunks.
export function isSimulated(
  provenance: string | string[] | null | undefined,
): boolean {
  if (!provenance) return false;
  return Array.isArray(provenance)
    ? provenance.includes("simulated")
    : provenance === "simulated";
}

export function metricKeyLabel(key: string): string {
  return key
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
