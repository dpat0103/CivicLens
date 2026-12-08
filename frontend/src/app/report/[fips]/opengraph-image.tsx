import { ImageResponse } from "next/og";
import { getAreaReport } from "@/lib/api";
import { formatValue } from "@/lib/format";
import { METRICS, metricLabel, ordinal, periodLabel } from "@/lib/metrics";
import { SERVER_FETCH_TIMEOUT_MS } from "@/lib/site";

export const alt = "A CivicLens town report: rent, income, property taxes and population, ranked among New Jersey towns";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const FACTS = ["median_rent", "median_household_income", "average_property_tax", "population"];

// Literal values of the design tokens in globals.css; the image renderer
// does not read CSS variables.
const C = {
  paper: "#f6f7f9",
  surface: "#ffffff",
  ink: "#0f1c2b",
  muted: "#4b5b6c",
  faint: "#5f6d7d",
  rule: "#c9d0d9",
  accent: "#1a4f8b",
};

function Mark() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <svg width="40" height="40" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="11" fill={C.accent} />
        <rect x="6.5" y="12" width="2.6" height="5.5" rx="0.6" fill="#fff" />
        <rect x="10.7" y="9" width="2.6" height="8.5" rx="0.6" fill="#fff" />
        <rect x="14.9" y="6.5" width="2.6" height="11" rx="0.6" fill="#fff" />
      </svg>
      <span style={{ fontSize: 30, fontWeight: 600, color: C.ink }}>CivicLens</span>
    </div>
  );
}

/** The social card for a town report: its name and four headline figures with their statewide rank. */
export default async function Image({ params }: { params: Promise<{ fips: string }> }) {
  const { fips } = await params;
  const report = await getAreaReport(fips, { timeoutMs: SERVER_FETCH_TIMEOUT_MS }).catch(() => null);
  const series = new Map(Object.values(report?.categories ?? {}).flat().map((s) => [s.metric_key, s]));
  const facts = FACTS.flatMap((key) => {
    const s = series.get(key);
    if (!s) return [];
    const ctx = report?.context[key];
    const rank = ctx && ctx.period === s.latest_period ? `${ordinal(ctx.rank)} of ${ctx.count} NJ towns` : null;
    return [{ key, value: formatValue(s.latest_value, METRICS[key]?.unit ?? s.unit), period: periodLabel(key, s.latest_period), rank }];
  });

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: C.paper,
          padding: "56px 64px",
          borderTop: `12px solid ${C.accent}`,
        }}
      >
        <Mark />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: report ? 76 : 64, fontWeight: 700, color: C.ink, letterSpacing: -1.5, lineHeight: 1.05 }}>
            {report ? report.location.name : "New Jersey town report"}
          </div>
          <div style={{ fontSize: 30, color: C.muted, marginTop: 12 }}>
            {report?.location.county ? `${report.location.county} County, New Jersey` : "Rent, income, taxes and new housing for 564 towns"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 20 }}>
          {facts.map((fact) => (
            <div
              key={fact.key}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                background: C.surface,
                border: `1px solid ${C.rule}`,
                padding: "20px 22px",
              }}
            >
              <span style={{ fontSize: 20, color: C.muted }}>{metricLabel(fact.key)}</span>
              <span style={{ fontSize: 40, fontWeight: 700, color: C.ink, marginTop: 6 }}>{fact.value}</span>
              <span style={{ fontSize: 18, color: C.faint, marginTop: 6 }}>{fact.rank ?? fact.period}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
