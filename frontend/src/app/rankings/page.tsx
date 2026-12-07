import type { Metadata } from "next";
import { connection } from "next/server";
import RankingsView from "@/components/RankingsView";
import { Callout, Container, PageHeader } from "@/components/ui";
import { getRankings, listMetrics, type MetricInfo, type Rankings } from "@/lib/api";
import { metricLabel } from "@/lib/metrics";

const DEFAULT_METRIC = "median_rent";

export async function generateMetadata({ searchParams }: PageProps<"/rankings">): Promise<Metadata> {
  const { metric } = await searchParams;
  const key = typeof metric === "string" ? metric : DEFAULT_METRIC;
  return {
    title: `${metricLabel(key)} rankings`,
    description: `Every New Jersey town ranked by ${metricLabel(key).toLowerCase()}, with the statewide distribution and a CSV download.`,
  };
}

export default async function RankingsPage({ searchParams }: PageProps<"/rankings">) {
  await connection();
  const { metric, county } = await searchParams;
  const requested = typeof metric === "string" ? metric : DEFAULT_METRIC;

  let metrics: MetricInfo[];
  let rankings: Rankings;
  try {
    metrics = await listMetrics();
    const key = metrics.some((m) => m.metric_key === requested) ? requested : DEFAULT_METRIC;
    rankings = await getRankings(key);
  } catch {
    return (
      <main>
        <PageHeader eyebrow="Rankings" title="Statewide rankings" />
        <Container className="py-12">
          <Callout tone="error">Rankings didn&rsquo;t load. The data server may be waking up; reload in a minute.</Callout>
        </Container>
      </main>
    );
  }

  return (
    <main>
      <PageHeader
        eyebrow="Rankings"
        title="Statewide rankings"
        dek="Every New Jersey town on one indicator, in a reporting period they share. Filter by county or download the table."
      />
      <Container className="py-10">
        <RankingsView
          key={rankings.metric.metric_key}
          metrics={metrics}
          rankings={rankings}
          initialCounty={typeof county === "string" ? county : ""}
        />
      </Container>
    </main>
  );
}
