import AskPanel from "@/components/AskPanel";

export const metadata = {
  title: "Ask | CivicLens",
  description:
    "Ask questions about New Jersey municipal statistics. Figures are read from the database; explanations are drawn from indexed records with sources attached.",
};

export default async function AskPage({ searchParams }: PageProps<"/ask">) {
  const { q } = await searchParams;
  const initialQuestion = typeof q === "string" ? q : undefined;

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="serif text-3xl tracking-tight text-ink">
        Ask about the data
      </h1>
      <p className="mt-3 max-w-[68ch] leading-relaxed text-ink-muted">
        Ask for a figure or compare towns in a particular reporting year.
        Figures come from the database. Method explanations quote the relevant
        source notes.
      </p>

      <div className="mt-8">
        <AskPanel initialQuestion={initialQuestion} />
      </div>

      <section className="mt-12 border-t border-rule pt-8">
        <h2 className="serif text-xl text-ink">
          What it can and cannot answer
        </h2>
        <div className="mt-4 grid gap-8 sm:grid-cols-2">
          <div>
            <h3 className="text-sm font-medium text-ink">Answerable</h3>
            <ul className="mt-2 space-y-1.5 text-sm text-ink-muted">
              <li>Median rent, income or population for a municipality</li>
              <li>Comparisons between two or more municipalities</li>
              <li>Why employment figures repeat across a county</li>
              <li>Why Census estimates cover five years</li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-medium text-ink">Outside the data</h3>
            <ul className="mt-2 space-y-1.5 text-sm text-ink-muted">
              <li>Crime, individual building permits or transit ridership</li>
              <li>School quality</li>
              <li>Forecasts and years outside the published data</li>
              <li>Elected officials, local news, planning applications</li>
              <li>Places outside New Jersey</li>
            </ul>
          </div>
        </div>
        <p className="mt-6 text-sm text-ink-faint">
          Questions outside the data get a plain refusal rather than a guess.
        </p>
      </section>
    </main>
  );
}
