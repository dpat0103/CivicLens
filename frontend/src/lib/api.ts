/**
 * Typed client for the CivicLens API. The interfaces mirror
 * backend/app/schemas.py by hand; backend tests check the field names.
 *
 * Production builds must set NEXT_PUBLIC_API_URL. Without it the browser
 * calls the visitor's own localhost.
 */
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface Location {
  id: number;
  fips: string;
  name: string;
  state: string;
  county: string | null;
  location_type: string;
  latitude: number | null;
  longitude: number | null;
}

/** "above" for a Census median published as its top code ($3,501 for "$3,500 or more"), "below" for its bottom code. */
export type Capped = "above" | "below" | null;

export interface MetricPoint {
  period: number;
  value: number;
  capped?: Capped;
}

export interface MetricSeries {
  category: string;
  metric_key: string;
  label: string;
  unit: string | null;
  latest_value: number;
  latest_period: number;
  latest_capped?: Capped;
  change_1y_pct: number | null;
  change_3y_pct: number | null;
  change_5y_pct: number | null;
  baseline_1y_period: number | null;
  baseline_3y_period: number | null;
  baseline_5y_period: number | null;
  history: MetricPoint[];
  source: string | null;
  source_url?: string | null;
  provenance?: string | null;
}

export interface HeadlineChange {
  metric_key: string;
  label: string;
  change_3y_pct: number;
  baseline_period: number | null;
  latest_period: number | null;
}

export interface Distribution {
  min: number | null;
  p10: number | null;
  p25: number | null;
  median: number | null;
  p75: number | null;
  p90: number | null;
  max: number | null;
}

/** Where one of a town's figures falls among NJ towns, or among counties for countywide figures. */
export interface MetricContext {
  period: number;
  scope: "municipality" | "county";
  measure: "value" | "per_1000";
  value: number;
  rank: number;
  /** Towns (or counties) sharing this value, this one included. */
  ties?: number;
  count: number;
  percentile: number | null;
  state: Distribution;
  county_median: number | null;
  county_rank: number | null;
  county_count: number | null;
  capped?: Capped;
}

export interface AreaReport {
  location: Location;
  categories: Record<string, MetricSeries[]>;
  headline_changes: HeadlineChange[];
  context: Record<string, MetricContext>;
}

export interface MetricInfo {
  metric_key: string;
  label: string;
  unit: string | null;
  category: string;
  period: number;
  periods: number[];
  scope: "municipality" | "county";
  measure: "value" | "per_1000";
}

export interface RankingRow {
  fips: string;
  name: string;
  county: string | null;
  value: number;
  compared_value: number;
  rank: number;
  capped?: Capped;
  provenance: string;
}

export interface Rankings {
  metric: MetricInfo;
  period: number;
  summary: Distribution;
  rows: RankingRow[];
}

export interface CompareRow {
  location: Location;
  metrics: Record<string, number | null>;
  metric_details?: Record<string, ComparisonValue>;
}

export interface ComparisonValue {
  value: number;
  period: number;
  capped?: Capped;
  baseline_value: number | null;
  baseline_period: number | null;
  baseline_capped?: Capped;
  source: string | null;
  source_url: string | null;
  per_thousand_residents: number | null;
  provenance: string;
}

export interface CompareResponse {
  metric_keys: string[];
  rows: CompareRow[];
}

class ApiError extends Error {
  status: number;
  /** Seconds to wait before trying again, from a 429's Retry-After header. */
  retryAfter: number | null;
  constructor(message: string, status: number, retryAfter: number | null = null) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

async function apiError(res: Response): Promise<ApiError> {
  const body = await res.json().catch(() => ({ detail: res.statusText }));
  // Validation errors carry a list of problems rather than a sentence.
  const message = typeof body.detail === "string" && body.detail ? body.detail : "Request failed";
  const retryAfter = Number(res.headers.get("Retry-After"));
  return new ApiError(message, res.status, retryAfter > 0 ? retryAfter : null);
}

/**
 * Server-side GETs are cached for a day: data changes only on a new release,
 * and a cached copy keeps a sleeping API host from blocking the page.
 * Failed fetches are not cached. Browsers ignore the `next` option.
 */
const REVALIDATE_SECONDS = 60 * 60 * 24;

/**
 * `timeoutMs` lets a server render give up on a sleeping API host and leave
 * the request to the browser, which can show progress while it waits.
 */
interface RequestOptions {
  timeoutMs?: number;
}

async function request<T>(path: string, { timeoutMs }: RequestOptions = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    next: { revalidate: REVALIDATE_SECONDS },
    signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
  });
  if (!res.ok) throw await apiError(res);
  return res.json();
}

async function post<T>(path: string, payload: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  if (!res.ok) throw await apiError(res);
  return res.json();
}

export function listLocations(q?: string, options?: RequestOptions): Promise<Location[]> {
  const suffix = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  return request<Location[]>(`/locations${suffix}`, options);
}

export function getAreaReport(fips: string, options?: RequestOptions): Promise<AreaReport> {
  return request<AreaReport>(`/locations/${fips}/report`, options);
}

export function listMetrics(): Promise<MetricInfo[]> {
  return request<MetricInfo[]>("/metrics");
}

export function getRankings(metricKey: string): Promise<Rankings> {
  return request<Rankings>(`/metrics/${encodeURIComponent(metricKey)}/rankings`);
}

export async function getPublishedComparison(fips: string[], signal: AbortSignal): Promise<CompareResponse> {
  const params = new URLSearchParams(fips.map((code) => ["fips", code]));
  const response = await fetch(`/api/compare?${params}`, { signal });
  if (!response.ok) throw await apiError(response);
  return response.json();
}

export type AskIntent =
  | "lookup"
  | "compare"
  | "explanatory"
  | "methodology"
  | "unsupported";

/**
 * A record an answer drew on. `chunk_id` prefixes identify the path:
 * "sql:" for a direct database query, "fact:" for a generated municipal
 * summary, "meth:" for a hand-written methodology note.
 *
 * `provenance` is an array on direct queries (one entry per underlying row)
 * and a single string on retrieved chunks; see isSimulated() in format.ts.
 */
export interface Citation {
  chunk_id: string;
  kind: string;
  fips: string | null;
  location_name: string | null;
  category: string | null;
  metric_keys: string[];
  periods: number[];
  sources: string[];
  source_urls: string[];
  provenance: string | string[] | null;
  score: number | null;
}

export interface RetrievalTrace {
  used: boolean;
  chunks: string[];
  top_score: number | null;
  generator: string | null;
  ranking?: "hybrid" | "lexical" | null;
  fallback_reason?: "provider_unavailable" | "invalid_selection" | null;
}

export interface ResolvedPlace {
  fips: string;
  name: string;
}

/**
 * "lookup" and "compare" answers are read from the database with no model.
 * "explanatory" and "methodology" answers are written from `citations`.
 */
export interface AskResponse {
  question: string;
  intent: AskIntent;
  answer: string;
  grounded: boolean;
  citations: Citation[];
  findings?: { text: string; citation_ids: string[] }[];
  clarification?: { prompt: string; choices: { label: string; question: string }[] } | null;
  resolved_places: ResolvedPlace[];
  provenance: string;
  suggestions: string[];
  retrieval: RetrievalTrace;
  /**
   * How numbers in generated text were verified. "passed": every number
   * appears in the cited records. "failed_fallback": the model introduced
   * one that did not, so a direct extract replaced its answer.
   * "not_applicable": no generated text (database answers and refusals).
   */
  numeric_check?: "not_applicable" | "passed" | "failed_fallback";
}

/** The API rejects longer questions (AskRequest in the backend). */
export const MAX_QUESTION_LENGTH = 300;

export function askQuestion(question: string): Promise<AskResponse> {
  return post<AskResponse>("/ask", { question });
}


export { ApiError, API_BASE };
