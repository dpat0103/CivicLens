import type { Metadata } from "next";
import { Container, PageIntro, TextLink } from "@/components/ui";

export const metadata: Metadata = {
  title: "Methodology",
  description: "Sources, reporting periods and caveats behind CivicLens town figures.",
};

const SOURCES = [
  {
    source: "American Community Survey",
    publisher: "U.S. Census Bureau",
    covers: "Rent, home value, income, poverty, education, age, population, commuting",
    geography: "Municipality",
    period: "Five-year estimate, e.g. 2020–2024",
    href: "https://www.census.gov/programs-surveys/acs",
  },
  {
    source: "Local Area Unemployment Statistics",
    publisher: "Bureau of Labor Statistics",
    covers: "Employment, unemployment rate",
    geography: "County",
    period: "Calendar-year average",
    href: "https://www.bls.gov/lau/",
  },
  {
    source: "Property tax and construction reports",
    publisher: "NJ Department of Community Affairs",
    covers: "Average residential tax bill, housing units authorized and certified",
    geography: "Municipality",
    period: "Calendar year",
    href: "https://www.nj.gov/dca/codes/reporter/",
  },
];

const NOTES = [
  {
    id: "acs",
    title: "Five-year Census estimates",
    body: "Each ACS figure pools survey responses from five years. Two estimates that share years share most of their sample, so CivicLens measures change only between windows that do not overlap, such as 2015–2019 to 2020–2024. Small differences can be survey noise, especially in towns under 10,000 people.",
    link: { label: "Census guidance on comparing ACS estimates", href: "https://www.census.gov/programs-surveys/acs/guidance/comparing-acs-data.html" },
  },
  {
    id: "housing-costs",
    title: "Rent and household income",
    body: "Gross rent includes rent and the utilities a tenant pays. Household income covers renters and owners. The rent-burden share counts renter households paying 30% or more of income on rent, among those for which the Census can compute the ratio. Dollar figures are as reported in each period, not adjusted for inflation.",
    link: { label: "Census table B25070", href: "https://api.census.gov/data/2024/acs/acs5/groups/B25070.html" },
  },
  {
    id: "taxes-construction",
    title: "Property taxes and new housing",
    body: "The tax figure is the average annual residential bill before credits and deductions. Authorized units are covered by building permits. Certified units were cleared for occupancy. A missing year means the town did not report, not that nothing was built.",
    link: { label: "NJ construction reporter", href: "https://www.nj.gov/dca/codes/reporter/" },
  },
  {
    id: "labor",
    title: "Employment is countywide",
    body: "BLS publishes these figures for counties, not municipalities. Every town in a county shows the same value, and rankings compare the 21 counties rather than towns.",
    link: { label: "BLS LAUS", href: "https://www.bls.gov/lau/" },
  },
  {
    id: "comparisons",
    title: "Comparisons",
    body: "Compare uses the most recent period every selected town reports, so no town is set against a newer release. A change appears only when every town has the same baseline period.",
  },
];

export default function MethodologyPage() {
  return (
    <main>
      <Container>
        <PageIntro kicker="Methodology" title="Where the numbers come from">
          Three public sources, matched to Census municipality codes for all 564 New Jersey towns.
        </PageIntro>
        <div className="grid gap-5 lg:grid-cols-3">
          {SOURCES.map((s, i) => (
            <article key={s.source} className="flex flex-col overflow-hidden rounded-2xl border border-rule bg-surface">
              <div className={`h-2 ${["bg-series-1", "bg-series-3", "bg-series-2"][i]}`} />
              <div className="flex flex-1 flex-col p-6">
                <p className="eyebrow">{s.publisher}</p>
                <h2 className="serif mt-3 text-2xl leading-tight font-semibold">
                  <a href={s.href} className="hover:text-accent hover:underline">{s.source} ↗</a>
                </h2>
                <p className="mt-3 mb-6 flex-1 leading-relaxed text-ink-muted">{s.covers}</p>
                <dl className="grid gap-2 border-t border-rule pt-4 text-sm">
                  {[["Geography", s.geography], ["Period", s.period]].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4">
                      <dt className="text-ink-faint">{label}</dt>
                      <dd className="text-right font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </article>
          ))}
        </div>

        <div className="mt-14 grid gap-12 lg:grid-cols-[13rem_1fr]">
          <nav aria-label="On this page" className="hidden lg:block">
            <div className="sticky top-24">
              <div className="eyebrow">On this page</div>
              <ul className="mt-3 space-y-2 text-sm">
                {NOTES.map((n) => (
                  <li key={n.id}>
                    <a href={`#${n.id}`} className="text-ink-muted hover:text-ink">
                      {n.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </nav>

          <div className="max-w-[74ch] divide-y divide-rule">
            {NOTES.map((n) => (
              <section key={n.id} id={n.id} className="scroll-mt-24 py-7 first:pt-0">
                <h2 className="serif text-2xl font-semibold text-ink">{n.title}</h2>
                <p className="mt-2 leading-relaxed text-ink-muted">{n.body}</p>
                {n.link && (
                  <p className="mt-3 text-sm">
                    <TextLink href={n.link.href}>{n.link.label}</TextLink>
                  </p>
                )}
              </section>
            ))}
          </div>
        </div>
      </Container>
    </main>
  );
}
