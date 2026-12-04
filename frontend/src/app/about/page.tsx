export const metadata = {
  title: "Method | CivicLens",
  description: "The sources and reporting periods behind CivicLens town comparisons.",
};

const sections = [
  {
    title: "Census estimates",
    body: "Housing costs, income, and commuting come from the American Community Survey. Each five-year estimate pools survey responses collected throughout the period shown. Compare the same period across towns, and use non-overlapping periods to read change over time. Small differences can reflect survey uncertainty, especially in smaller towns.",
    source: "Census guidance on comparing survey estimates",
    href: "https://www.census.gov/programs-surveys/acs/guidance/comparing-acs-data.html",
  },
  {
    title: "Rent and household income",
    body: "Gross rent includes rent and utilities paid by tenants. Median household income covers renting and owner households. The share of renters spending at least 30% of income on rent uses households for which the Census can compute that ratio. Historical dollar amounts use the dollars reported in each period.",
    source: "Census rent-to-income table",
    href: "https://api.census.gov/data/2024/acs/acs5/groups/B25070.html",
  },
  {
    title: "Property taxes and new housing",
    body: "The tax figure is the average annual residential bill before credits and deductions. Authorized units count housing covered by permits. Certified units count housing cleared for occupancy. Both are calendar-year measures. A gap means CivicLens has no reported figure for that town and year.",
    source: "New Jersey construction statistics",
    href: "https://www.nj.gov/dca/codes/reporter/",
  },
  {
    title: "Employment is countywide",
    body: "Employment and unemployment come from the Bureau of Labor Statistics Local Area Unemployment Statistics program. Towns in the same county share these county-level annual values.",
    source: "BLS Local Area Unemployment Statistics",
    href: "https://www.bls.gov/lau/",
  },
];

export default function AboutPage() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <h1 className="serif text-3xl tracking-tight text-ink">About the data</h1>
      <div className="mt-6 max-w-3xl divide-y divide-rule">
        {sections.map(({ title, body, source, href }) => (
          <section key={title} className="py-6">
            <h2 className="serif text-xl text-ink">{title}</h2>
            <p className="mt-2 leading-relaxed text-ink-muted">{body}</p>
            <a href={href} className="mt-3 inline-block text-sm text-accent underline underline-offset-4">{source}</a>
          </section>
        ))}
      </div>
    </main>
  );
}
