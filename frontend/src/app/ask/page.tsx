import type { Metadata } from "next";
import AskPanel from "@/components/AskPanel";
import { Container, PageHeader } from "@/components/ui";

export const metadata: Metadata = {
  title: "Ask",
  description: "Ask for a New Jersey town figure or comparison in plain language. Answers cite their sources.",
};

const CAN = [
  "A figure for a town, such as median rent or the average tax bill",
  "A comparison of two or more towns",
  "A figure for a specific reporting year",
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
      <PageHeader
        eyebrow="Ask"
        title="Ask about a town"
        dek="Figures are read from the CivicLens database. Questions outside the data get a refusal, not a guess."
      />
      <Container className="grid gap-12 py-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <AskPanel initialQuestion={initialQuestion} />

        <aside className="space-y-8 text-sm">
          <div>
            <h2 className="eyebrow">It can answer</h2>
            <ul className="mt-3 space-y-2 text-ink-muted">
              {CAN.map((item) => (
                <li key={item} className="flex gap-2">
                  <span aria-hidden="true" className="text-favourable">✓</span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="eyebrow">Outside the data</h2>
            <ul className="mt-3 space-y-2 text-ink-muted">
              {CANNOT.map((item) => (
                <li key={item} className="flex gap-2">
                  <span aria-hidden="true" className="text-ink-faint">–</span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </Container>
    </main>
  );
}
