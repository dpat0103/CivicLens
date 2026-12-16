import type { Metadata } from "next";
import AskPanel from "@/components/AskPanel";
import { Container, PageIntro } from "@/components/ui";

export const metadata: Metadata = {
  title: "Ask",
  description: "Ask for a New Jersey town figure or comparison in plain language. Answers cite their sources.",
};

const CAN = [
  "A figure for a town, such as median rent or the average tax bill",
  "A comparison of two or more towns",
  "A figure for a specific year or a change over time",
  "How a source or reporting period works",
];

const CANNOT = [
  "Crime, schools or transit ridership",
  "Forecasts, or years CivicLens has no data for",
  "Officials, news or planning applications",
  "Places outside New Jersey",
];

export default async function AskPage({ searchParams }: PageProps<"/ask">) {
  const { q } = await searchParams;
  const initialQuestion = typeof q === "string" ? q : undefined;

  return (
    <main>
      <Container>
        <PageIntro kicker="Ask CivicLens" title="What would you like to know?">
          Ask about a New Jersey town, compare places or check how a figure was measured.
        </PageIntro>
        <AskPanel initialQuestion={initialQuestion} />
        <details className="mt-8 rounded-2xl border border-rule bg-surface p-5 sm:p-6">
          <summary className="font-semibold">What can CivicLens answer?</summary>
          <div className="mt-5 grid gap-6 md:grid-cols-2">
            {[CAN, CANNOT].map((list, i) => (
              <div key={i}>
                <h2 className="eyebrow">{i ? "Outside the data" : "In the data"}</h2>
                <ul className="mt-3 space-y-2 text-sm text-ink-muted">
                  {list.map((item) => <li key={item} className="flex gap-2">
                    <span aria-hidden="true" className={i ? "text-ink-faint" : "text-accent"}>{i ? "–" : "✓"}</span>
                    {item}
                  </li>)}
                </ul>
              </div>
            ))}
          </div>
        </details>
      </Container>
    </main>
  );
}
