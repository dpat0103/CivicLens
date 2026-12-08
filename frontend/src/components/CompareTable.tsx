import Link from "next/link";
import type { CompareResponse } from "@/lib/api";
import { formatPct, formatValue } from "@/lib/format";
import { CATEGORY_LABELS, CATEGORY_ORDER, METRICS, cappedSide, formatMetric, metricLabel, periodLabel } from "@/lib/metrics";

function changeText(unit: string, value: number, baseline: number) {
  if (unit === "%") {
    const pts = value - baseline;
    return `${pts > 0 ? "+" : ""}${pts.toFixed(1)} pts`;
  }
  return baseline === 0 ? `from ${formatValue(baseline, unit)}` : formatPct((value / baseline - 1) * 100);
}

export default function CompareTable({ data }: { data: CompareResponse }) {
  const { metric_keys, rows } = data;
  const groups = CATEGORY_ORDER.map((cat) => ({
    cat,
    keys: Object.keys(METRICS).filter((key) => metric_keys.includes(key) && METRICS[key].category === cat),
  })).filter((g) => g.keys.length);

  return (
    <div className="overflow-x-auto border border-rule bg-surface">
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <caption className="sr-only">Indicators for the selected towns, on reporting periods they share</caption>
        <thead>
          <tr className="border-b-2 border-ink">
            <th scope="col" className="eyebrow w-[28%] px-5 py-4 text-left align-bottom font-semibold">
              Indicator
            </th>
            {rows.map((row) => (
              <th key={row.location.fips} scope="col" className="px-5 py-4 text-left align-bottom">
                <Link href={`/report/${row.location.fips}`} className="font-semibold text-ink hover:text-accent">
                  {row.location.name}
                </Link>
                <span className="block text-xs font-normal text-ink-faint">{row.location.county} County</span>
              </th>
            ))}
          </tr>
        </thead>
        {groups.map(({ cat, keys }) => (
          <tbody key={cat}>
            <tr>
              <th scope="colgroup" colSpan={rows.length + 1} className="eyebrow bg-paper px-5 py-2 text-left font-semibold">
                {CATEGORY_LABELS[cat]}
              </th>
            </tr>
            {keys.map((key) => {
              const unit = METRICS[key].unit;
              const values = rows.map((row) => row.metric_details?.[key]?.value ?? row.metrics[key] ?? null);
              const max = Math.max(...values.map((v) => v ?? 0));
              return (
                <tr key={key} className="border-b border-rule last:border-0">
                  <th scope="row" className="px-5 py-3.5 text-left align-top font-normal">
                    <span className="text-ink">{metricLabel(key)}</span>
                    <span className="mt-0.5 block text-xs text-ink-faint">{METRICS[key].note}</span>
                  </th>
                  {rows.map((row, i) => {
                    const detail = row.metric_details?.[key];
                    const value = values[i];
                    return (
                      <td key={row.location.fips} className="px-5 py-3.5 align-top">
                        <span className="tabular font-semibold text-ink">{formatMetric(key, value, unit)}</span>
                        {value != null && max > 0 && (
                          <span aria-hidden="true" className="mt-1.5 block h-1 w-full max-w-[9rem] rounded-full bg-paper">
                            <span
                              className="block h-1 rounded-full bg-series-1/70"
                              style={{ width: `${Math.max(2, (value / max) * 100)}%` }}
                            />
                          </span>
                        )}
                        {detail && (
                          <span className="tabular mt-1.5 block text-xs text-ink-faint">
                            {periodLabel(key, detail.period)}
                            {detail.baseline_value != null &&
                              detail.baseline_period != null &&
                              !cappedSide(key, detail.value) &&
                              !cappedSide(key, detail.baseline_value) && (
                              <>
                                {" · "}
                                <span className="text-ink-muted">{changeText(unit, detail.value, detail.baseline_value)}</span>{" "}
                                since {periodLabel(key, detail.baseline_period)}
                              </>
                            )}
                          </span>
                        )}
                        {detail?.per_thousand_residents != null && (
                          <span className="block text-xs text-ink-faint">{detail.per_thousand_residents} per 1,000 residents</span>
                        )}
                        {detail?.provenance === "simulated" && <span className="block text-xs text-flag">Demo data</span>}
                        {detail?.source_url && (
                          <a
                            href={detail.source_url}
                            className="text-xs text-ink-faint underline-offset-4 hover:text-accent hover:underline"
                          >
                            Source
                          </a>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}
