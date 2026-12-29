import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Capped, ComparisonValue, CompareResponse, Location } from "@/lib/api";
import { townRelease } from "@/lib/town-catalog";

type Point = [period: number, value: number, cap: Capped, sourceIndex: number, perThousand: number | null];

interface Series {
  provenance: "measured" | "simulated";
  points: Point[];
}

interface Release {
  release: string;
  metrics: { key: string; baselineYears: number }[];
  sources: [source: string | null, url: string | null][];
  towns: Record<string, Partial<Record<string, Series>>>;
}

let release: Promise<Release> | undefined;

function readRelease(): Promise<Release> {
  const file = path.join(process.cwd(), "src", "data", "comparison-release.json");
  release ??= readFile(file, "utf8").then((text) => {
    const data: Release = JSON.parse(text);
    if (data.release !== townRelease) {
      throw new Error("The town catalog and comparison data belong to different releases.");
    }
    return data;
  });
  return release;
}

function sharedPeriods(series: (Series | undefined)[]): number[] {
  return series[0]?.points
    .map(([period]) => period)
    .filter((period) => series.every((town) => town?.points.some(([year]) => year === period))) ?? [];
}

export async function comparePublishedTowns(locations: Location[]): Promise<CompareResponse> {
  const snapshot = await readRelease();
  const histories = locations.map((location) => snapshot.towns[location.fips]);
  const metrics = snapshot.metrics.filter(({ key }) => histories.some((town) => town[key]));
  const periods = metrics.map(({ key, baselineYears }) => {
    const shared = sharedPeriods(histories.map((town) => town[key]));
    const current = shared.at(-1);
    const baseline = current === undefined
      ? undefined
      : shared.findLast((period) => period <= current - baselineYears);
    return { key, current, baseline };
  });

  const rows = locations.map((location, index) => {
    const town = histories[index];
    const latest: Record<string, number | null> = {};
    const details: Record<string, ComparisonValue> = {};

    for (const { key, current, baseline } of periods) {
      const series = town[key];
      const last = series?.points.at(-1);
      latest[key] = last?.[1] ?? null;
      if (!series || !last) continue;

      // Without a common year, the API shows each town's latest value with no baseline.
      const [period, value, cap, sourceIndex, perThousand] =
        series.points.find(([year]) => year === current) ?? last;
      const earlier = series.points.find(([year]) => year === baseline);
      const [source, sourceUrl] = snapshot.sources[sourceIndex];

      details[key] = {
        value,
        period,
        capped: cap,
        baseline_value: earlier?.[1] ?? null,
        baseline_period: earlier?.[0] ?? null,
        baseline_capped: earlier?.[2] ?? null,
        source,
        source_url: sourceUrl,
        per_thousand_residents: perThousand,
        provenance: series.provenance,
      };
    }

    return { location, metrics: latest, metric_details: details };
  });

  return { metric_keys: metrics.map(({ key }) => key), rows };
}
