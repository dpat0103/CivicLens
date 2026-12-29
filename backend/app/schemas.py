from pydantic import BaseModel, ConfigDict, StringConstraints
from typing import Annotated, Literal, Optional

# Longer than any real question, short enough to bound retrieval and model cost.
MAX_QUESTION_LENGTH = 300


class LocationOut(BaseModel):
    id: int
    fips: str
    name: str
    state: str
    county: Optional[str] = None
    location_type: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None

    model_config = ConfigDict(from_attributes=True)


# "above" when a Census median is published as its top code ($3,501 for
# "$3,500 or more"), "below" for its bottom code. See app/census_caps.py.
Capped = Optional[Literal["above", "below"]]


class MetricPoint(BaseModel):
    period: int
    value: float
    capped: Capped = None


class MetricSeries(BaseModel):
    category: str
    metric_key: str
    label: str
    unit: Optional[str] = None
    latest_value: float
    latest_period: int
    latest_capped: Capped = None
    change_1y_pct: Optional[float] = None
    change_3y_pct: Optional[float] = None
    change_5y_pct: Optional[float] = None
    # The period each change was actually measured from. Differs from
    # latest_period minus N when the exact year was missing and the nearest
    # earlier observation was used instead.
    baseline_1y_period: Optional[int] = None
    baseline_3y_period: Optional[int] = None
    baseline_5y_period: Optional[int] = None
    history: list[MetricPoint]
    source: Optional[str] = None
    source_url: Optional[str] = None
    provenance: Optional[str] = None


class HeadlineChange(BaseModel):
    metric_key: str
    label: str
    change_3y_pct: float
    baseline_period: Optional[int] = None
    latest_period: Optional[int] = None


class Distribution(BaseModel):
    min: Optional[float] = None
    p10: Optional[float] = None
    p25: Optional[float] = None
    median: Optional[float] = None
    p75: Optional[float] = None
    p90: Optional[float] = None
    max: Optional[float] = None


class MetricContext(BaseModel):
    """Where one of a town's figures falls among New Jersey towns (or counties)."""

    period: int
    scope: str  # "municipality" | "county"
    measure: str  # "value" | "per_1000"
    value: float  # the compared value: per 1,000 residents when measure is per_1000
    rank: int  # 1 is the highest
    ties: int = 1  # towns (or counties) sharing this value, this one included
    count: int
    percentile: Optional[int] = None  # share of the others with a lower value
    state: Distribution
    county_median: Optional[float] = None
    county_rank: Optional[int] = None
    county_count: Optional[int] = None
    capped: Capped = None


class MetricInfo(BaseModel):
    metric_key: str
    label: str
    unit: Optional[str] = None
    category: str
    period: int  # the period rankings use
    periods: list[int]
    scope: str
    measure: str


class RankingRow(BaseModel):
    fips: str
    name: str
    county: Optional[str] = None
    value: float
    compared_value: float
    rank: int
    capped: Capped = None
    provenance: str


class Rankings(BaseModel):
    metric: MetricInfo
    period: int
    summary: Distribution
    rows: list[RankingRow]


class AreaReport(BaseModel):
    location: LocationOut
    categories: dict[str, list[MetricSeries]]
    headline_changes: list[HeadlineChange]
    context: dict[str, MetricContext] = {}


class ComparisonValue(BaseModel):
    value: float
    period: int
    capped: Capped = None
    baseline_value: Optional[float] = None
    baseline_period: Optional[int] = None
    baseline_capped: Capped = None
    source: Optional[str] = None
    source_url: Optional[str] = None
    per_thousand_residents: Optional[float] = None
    provenance: str


class CompareRow(BaseModel):
    location: LocationOut
    metrics: dict[str, Optional[float]]
    metric_details: dict[str, ComparisonValue]


class CompareResponse(BaseModel):
    metric_keys: list[str]
    rows: list[CompareRow]


class Citation(BaseModel):
    chunk_id: str
    kind: str
    fips: Optional[str] = None
    location_name: Optional[str] = None
    category: Optional[str] = None
    metric_keys: list[str] = []
    periods: list[int] = []
    sources: list[str] = []
    source_urls: list[str] = []
    provenance: object = None
    score: Optional[float] = None


class RetrievalTrace(BaseModel):
    used: bool
    chunks: list[str] = []
    top_score: Optional[float] = None
    generator: Optional[str] = None
    ranking: Optional[str] = None
    fallback_reason: Optional[str] = None
    evidence_ms: Optional[float] = None
    selection_ms: Optional[float] = None


class ResolvedPlaceOut(BaseModel):
    fips: str
    name: str


class AskRequest(BaseModel):
    question: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_QUESTION_LENGTH)
    ]


class AskFinding(BaseModel):
    text: str
    citation_ids: list[str]


class AskClarificationChoice(BaseModel):
    label: str
    question: str


class AskClarification(BaseModel):
    prompt: str
    choices: list[AskClarificationChoice]


class AskResponse(BaseModel):
    question: str
    intent: str
    answer: str
    grounded: bool
    citations: list[Citation]
    resolved_places: list[ResolvedPlaceOut]
    provenance: str
    # Offered when a question can't be answered, so a refusal points
    # somewhere instead of just closing the door.
    suggestions: list[str] = []
    retrieval: RetrievalTrace
    # How the numbers in a generated answer were checked: "not_applicable"
    # for SQL answers and refusals, "passed" when every number appears in
    # the retrieved records, "failed_fallback" when the model introduced one
    # that did not and the extractive answer was shown instead.
    numeric_check: str = "not_applicable"
    findings: list[AskFinding] = []
    clarification: AskClarification | None = None


class CorpusStats(BaseModel):
    total_chunks: int
    by_kind: dict[str, int]
    embedding_provider: list[str]
    embedding_index_id: list[str] = []
    embedding_dim: list[int] = []
