import Link from "next/link";
import LocationSearch from "@/components/LocationSearch";
import { Container } from "@/components/ui";
import { Icon } from "@/components/Icon";

const SUGGESTED = [
  { name: "Montclair", fips: "3401347500" },
  { name: "Hoboken", fips: "3401732250" },
  { name: "Princeton", fips: "3402160900" },
  { name: "Jersey City", fips: "3401736000" },
];

const COVERAGE = [
  { value: "564", label: "municipalities", icon: "town" },
  { value: "21", label: "counties", icon: "map" },
  { value: "19", label: "indicators", icon: "chart" },
  { value: "3", label: "public sources", icon: "archive" },
] as const;

const EXPLORE = [
  { title: "Town reports", body: "See what’s changing in your town, from rents to commutes.", href: "/places", icon: "town", tone: "bg-[#e2f0e7] text-[#13654d]" },
  { title: "Rankings", body: "Find where each town stands on one measure across the state.", href: "/rankings", icon: "chart", tone: "bg-[#fdefd3] text-[#96500c]" },
  { title: "Compare towns", body: "Line up two to six towns and compare the same years.", href: "/compare", icon: "compare", tone: "bg-[#e3edf5] text-[#2d6089]" },
  { title: "Ask CivicLens", body: "Ask a question in your own words and follow the sources.", href: "/ask", icon: "ask", tone: "bg-[#fae5d9] text-[#a44425]" },
] as const;

export default function HomePage() {
  return (
    <main>
      <section className="landscape">
        <Container className="relative py-12 sm:py-16 lg:py-[4.5rem]">
          <div className="max-w-[34rem] md:w-[54%] lg:w-1/2">
            <div className="kicker">The Garden State atlas</div>
            <h1 className="serif mt-5 text-[clamp(2.6rem,13vw,4.5rem)] leading-[0.99] font-semibold tracking-[-0.05em] md:text-[clamp(3.5rem,6.1vw,5.5rem)]">
              New Jersey,<br /><em className="text-accent">town by town.</em>
            </h1>
            <p className="mt-5 max-w-[28rem] text-lg leading-relaxed text-ink-muted lg:text-xl">
              Explore housing, income, property taxes and more across every town in New Jersey.
            </p>
            <div className="mt-7 max-w-[32rem]">
              <LocationSearch placeholder="Search for a town" />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 sm:gap-x-4 text-sm">
              <span className="text-ink-muted">Try</span>
              {SUGGESTED.map((town) => (
                <Link key={town.fips} href={`/report/${town.fips}`}
                  className="font-medium last:max-[380px]:hidden text-accent underline decoration-accent/35 underline-offset-4 hover:decoration-accent">
                  {town.name}
                </Link>
              ))}
            </div>
          </div>
        </Container>
      </section>

      <div className="bg-[#113f36] text-white">
        <Container>
          <dl className="grid grid-cols-2 gap-y-5 py-6 md:grid-cols-4">
            {COVERAGE.map(({ value, label, icon }) => (
              <div key={label} className="flex items-center justify-center gap-2 border-white/20 even:border-l md:not-first:border-l lg:gap-5">
                <dt className="order-last text-xs min-[370px]:text-[13px] text-[#d3e6dd] lg:text-base">{label}</dt>
                <dd className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight lg:gap-4 lg:text-[2rem]">
                  <Icon name={icon} className="hidden text-[#ffcb7d] lg:block lg:size-8" size={23} />
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </Container>
      </div>

      <Container className="pt-11 sm:pt-14">
        <h2 className="serif text-4xl font-semibold tracking-tight sm:text-[2.65rem]">Explore CivicLens</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {EXPLORE.map(({ title, body, href, icon, tone }) => (
            <Link key={href} href={href} className={`group rounded-2xl p-6 transition-transform hover:-translate-y-1 ${tone}`}>
              <div className="flex items-center justify-between">
                <Icon name={icon} size={36} />
                <Icon name="arrow" className="-rotate-45 transition-transform group-hover:rotate-0" size={24} />
              </div>
              <h3 className="serif mt-6 text-[1.65rem] font-semibold leading-tight tracking-tight text-ink">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{body}</p>
            </Link>
          ))}
        </div>
        <div className="mt-12 grid gap-8 border-t border-rule pt-10 md:grid-cols-2 md:gap-16">
          <section>
            <div className="kicker">Featured comparison</div>
            <h2 className="serif mt-4 text-3xl font-semibold tracking-tight">Montclair and Bloomfield</h2>
            <p className="mt-2 leading-relaxed text-ink-muted">How do rent, household income and tax bills compare in these neighboring Essex County towns?</p>
            <Link href="/compare?fips=3401347500&fips=3401306260" className="mt-4 inline-flex items-center gap-2 font-semibold text-accent hover:underline">
              Open the comparison <Icon name="arrow" size={17} />
            </Link>
          </section>
          <section>
            <div className="kicker">Behind the figures</div>
            <h2 className="serif mt-4 text-3xl font-semibold tracking-tight">Built from public records</h2>
            <p className="mt-2 leading-relaxed text-ink-muted">Trace each figure to its source, check which years it covers and see where a town has missing data.</p>
            <Link href="/about" className="mt-4 inline-flex items-center gap-2 font-semibold text-accent hover:underline">
              Read the methodology <Icon name="arrow" size={17} />
            </Link>
          </section>
        </div>
      </Container>
    </main>
  );
}
