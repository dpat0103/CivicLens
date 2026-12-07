import Link from "next/link";
import LocationSearch from "@/components/LocationSearch";
import { SOURCES } from "@/lib/site";
import { Container, buttonClass } from "@/components/ui";

const SUGGESTED = [
  { name: "Montclair", fips: "3401347500" },
  { name: "Hoboken", fips: "3401732250" },
  { name: "Princeton", fips: "3402160900" },
  { name: "Jersey City", fips: "3401736000" },
  { name: "Newark", fips: "3401351000" },
];

const COVERAGE = [
  { value: "564", label: "municipalities" },
  { value: "21", label: "counties" },
  { value: "19", label: "indicators" },
  { value: "3", label: "public sources" },
];

const INDICATORS = [
  { group: "Housing", items: ["Median rent", "Median home value", "Renters paying 30%+ of income", "Average property tax bill", "New housing units"] },
  { group: "People and income", items: ["Population", "Median household income", "Poverty rate", "Bachelor's degree or higher"] },
  { group: "Work and commuting", items: ["Unemployment rate (county)", "Average commute", "Share commuting by transit"] },
];

const ENTRY_POINTS = [
  {
    eyebrow: "Town report",
    title: "Everything about one town",
    body: "Housing costs against income, tax bills, new construction and how each figure has moved since the last non-overlapping Census period.",
    href: "/report/3401347500",
    cta: "See Montclair",
  },
  {
    eyebrow: "Rankings",
    title: "Every town, ranked",
    body: "Sort all 564 towns by rent, income, tax bills or new housing per resident. Filter by county and download the table.",
    href: "/rankings",
    cta: "Open rankings",
  },
  {
    eyebrow: "Compare",
    title: "Montclair and Bloomfield",
    body: "Two neighbouring Essex County towns side by side on rent, income, taxes and new housing, using periods both towns report.",
    href: "/compare?fips=3401347500&fips=3401306260",
    cta: "Open the comparison",
  },
  {
    eyebrow: "Ask",
    title: "Ask in plain language",
    body: "“What was the median rent in Princeton in 2019?” Answers come from the database with the source attached.",
    href: "/ask",
    cta: "Ask a question",
  },
];

const PRINCIPLES = [
  {
    title: "Matched periods",
    body: "Towns are compared on a reporting period they all share, and Census changes skip overlapping five-year windows.",
  },
  {
    title: "A source on every figure",
    body: "Each number links to the Census, BLS or NJ DCA release it came from.",
  },
  {
    title: "Gaps stay visible",
    body: "A town that didn't report shows a gap, not a zero. County-level figures are labelled as county-level.",
  },
];

export default function HomePage() {
  return (
    <main>
      <section className="border-b border-rule bg-surface">
        <Container className="grid gap-12 py-14 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16 lg:py-20">
          <div>
            <div className="eyebrow">New Jersey · all 564 municipalities</div>
            <h1 className="serif mt-4 max-w-2xl text-[2.6rem] font-semibold leading-[1.08] tracking-tight text-ink sm:text-[3.25rem]">
              See how your town compares with the rest of New Jersey.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-muted">
              Rent, household income, property taxes and new housing for every town in the state, from Census,
              Labor Department and NJ Community Affairs records.
            </p>

            <div className="mt-8 max-w-xl">
              <LocationSearch placeholder="Search for a town, e.g. Maplewood" />
              <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">
                <span className="mr-1 text-ink-faint">Try</span>
                {SUGGESTED.map((town) => (
                  <Link
                    key={town.fips}
                    href={`/report/${town.fips}`}
                    className="rounded-full border border-rule px-3 py-1 text-ink-muted transition-colors hover:border-accent hover:text-accent"
                  >
                    {town.name}
                  </Link>
                ))}
              </div>
            </div>

            <dl className="mt-12 grid max-w-xl grid-cols-2 gap-y-5 border-t border-rule pt-6 sm:grid-cols-4">
              {COVERAGE.map(({ value, label }) => (
                <div key={label} className="flex flex-col-reverse">
                  <dt className="text-sm text-ink-muted">{label}</dt>
                  <dd className="text-2xl font-semibold tracking-tight text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <aside aria-labelledby="inside-heading" className="self-start border border-rule bg-paper p-6">
            <h2 id="inside-heading" className="eyebrow">
              In every town report
            </h2>
            <div className="mt-4 space-y-5">
              {INDICATORS.map(({ group, items }) => (
                <div key={group}>
                  <h3 className="text-sm font-semibold text-ink">{group}</h3>
                  <ul className="mt-1.5 space-y-1 text-sm text-ink-muted">
                    {items.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-seq-3" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <Link href="/about" className="mt-5 inline-block text-sm font-medium text-accent hover:underline">
              Methodology
            </Link>
          </aside>
        </Container>
      </section>

      <Container className="py-16">
        <h2 className="sr-only">Ways to explore</h2>
        <div className="grid gap-px overflow-hidden border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-4">
          {ENTRY_POINTS.map((entry) => (
            <Link key={entry.href} href={entry.href} className="group flex flex-col bg-surface p-7 transition-colors hover:bg-accent-soft/40">
              <span className="eyebrow">{entry.eyebrow}</span>
              <span className="serif mt-3 text-xl font-semibold text-ink">{entry.title}</span>
              <span className="mt-2 flex-1 text-sm leading-relaxed text-ink-muted">{entry.body}</span>
              <span className="mt-6 text-sm font-medium text-accent group-hover:underline group-hover:underline-offset-4">
                {entry.cta} →
              </span>
            </Link>
          ))}
        </div>
      </Container>

      <section className="border-y border-rule bg-surface">
        <Container className="grid gap-12 py-16 lg:grid-cols-2">
          <div>
            <h2 className="serif text-2xl font-semibold tracking-tight text-ink">Built from public records</h2>
            <ul className="mt-6 divide-y divide-rule border-y border-rule">
              {SOURCES.map((source) => (
                <li key={source.name} className="flex items-baseline justify-between gap-6 py-4">
                  <div>
                    <a href={source.href} className="font-medium text-ink hover:text-accent">
                      {source.name}
                    </a>
                    <p className="text-sm text-ink-muted">{source.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="serif text-2xl font-semibold tracking-tight text-ink">How the numbers are handled</h2>
            <dl className="mt-6 space-y-6">
              {PRINCIPLES.map(({ title, body }) => (
                <div key={title}>
                  <dt className="font-semibold text-ink">{title}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-ink-muted">{body}</dd>
                </div>
              ))}
            </dl>
            <Link href="/about" className={`mt-8 ${buttonClass.secondary}`}>
              Read the methodology
            </Link>
          </div>
        </Container>
      </section>
    </main>
  );
}
