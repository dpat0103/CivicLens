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
