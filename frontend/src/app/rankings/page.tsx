import type { Metadata } from "next";
import { connection } from "next/server";
import RankingsView from "@/components/RankingsView";
import { Callout, Container, PageIntro } from "@/components/ui";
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
        <Container>
          <PageIntro kicker="New Jersey" title="Statewide rankings">
            Compare towns over the same reporting period.
          </PageIntro>
          <Callout tone="error">Rankings didn&rsquo;t load. The data server may be waking up. Reload in a minute.</Callout>
        </Container>
      </main>
    );
  }

  return (
    <main>
      <Container>
        <PageIntro kicker="New Jersey" title="Statewide rankings">
          Choose an indicator to see how towns compare over the same reporting period.
        </PageIntro>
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
